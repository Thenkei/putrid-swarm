// node --import tsx tools/dance-hall-check.mjs [URL or path to a built game] [capture directory] [fr,en]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { newCampaign, travelTo, clockLabel } from '../src/core/game.ts';
import { LOCATIONS } from '../src/core/data/locations.ts';
import { streetNoise } from '../src/core/street-noise.ts';
const [path, dir, only = 'fr,en'] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const host = '127.0.0.1';
const server = !path || path === 'dev' ? await createServer({server:{host,port:Number(process.env.PS_PORT ?? 4972),hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];

const travel=LOCATIONS.townhall.travelHours;
function visit({day=4,free=45,aim=30,flags={}}={}) {
  const away={...newCampaign(54),day,orchard:'spared'};
  const trip=travelTo(away,'townhall',aim).value.state;
  return {...trip,hoursLeft:travel+free/60,encounter:null,flags:{...trip.flags,['met:mayor:'+day]:1,...flags},
    outing:{...trip.outing,major:true,yardMinutes:aim}};
}
const home=visit();
const layouts=[[1280,720],[1024,768],[1920,1080]];
try {
  // On a computer: without sound or movement in French, with both in English.
  for (const [lang,heard] of [['fr',false],['en',true]].filter(([lang]) => only.split(',').includes(lang))) {
    const phone = false, [width,height] = [1280,720];
    const page = await browser.newPage({viewport:{width,height},hasTouch:phone,isMobile:phone,reducedMotion:heard?'no-preference':'reduce'});
    page.setDefaultTimeout(30000);
    page.setDefaultNavigationTimeout(90000);
    page.on('pageerror', e=>errors.push(e.message));
    await page.addInitScript(({lang,home})=>{
      const key='putrid-swarm.save.v1';
      if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(home));
      for (const [k,v] of Object.entries({lang,coach:'1',sound:lang==='fr'?'off':'on',volume:'0.01',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
    },{lang,home});
    if(heard)await page.addInitScript(()=>{
      // Observe actual scheduled Web Audio sources without replacing their sound.
      const proto=AudioBufferSourceNode.prototype;
      const start=proto.start;
      window.loops=[];
      proto.start=function(...args){
        if(this.loop){
          const track={at:args[0],ended:false};
          window.loops.push(track);
          this.addEventListener('ended',()=>track.ended=true);
        }
        return start.apply(this,args);
      };
      // The music is a recording played by the same graph (engine/track.ts), not an <audio> element: followed from its
      // download to its source, and heard at the gain it goes out by.
      const named=new WeakMap();
      const bytes=Response.prototype.arrayBuffer;
      Response.prototype.arrayBuffer=async function(){
        const data=await bytes.call(this);
        named.set(data,this.url);
        return data;
      };
      const decode=BaseAudioContext.prototype.decodeAudioData;
      BaseAudioContext.prototype.decodeAudioData=async function(data,...rest){
        const url=named.get(data);
        const buffer=await decode.call(this,data,...rest);
        named.set(buffer,url);
        return buffer;
      };
      const connect=AudioNode.prototype.connect;
      window.music=[];
      AudioNode.prototype.connect=function(node,...rest){
        const url=this instanceof AudioBufferSourceNode && named.get(this.buffer);
        if(url && /mus_/.test(url)){
          const track={url,gain:node.gain,context:this.context,from:this.context.currentTime,ended:false};
          window.music.push(track);
          this.addEventListener('ended',()=>track.ended=true);
        }
        return connect.call(this,node,...rest);
      };
    });
    const save = ()=>page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
    const click = selector => phone ? page.locator(selector).tap() : page.locator(selector).click();
    const text = selector => page.locator(selector).innerText();
    const shot = async name => {
      if (dir) await page.screenshot({path:dir+'/'+lang+page.viewportSize().width+'-'+name+'.png'});
    };

    const resize = async ([width,height]) => {
      await page.setViewportSize({width,height});
      await page.waitForTimeout(100);
    };
    const enter = async state => {
      if (state) await page.evaluate(game=>localStorage.setItem('putrid-swarm.save.v1',JSON.stringify(game)),state);
      if (page.url()==='about:blank') await page.goto(url);
      else await page.reload();
      if (phone) await click('.gate button');
      await click('[data-menu-item=continue]');
      await page.locator('.loc-leave button').waitFor();
    };

    const inspect = async selector => {
      const prop = page.locator(selector);
      await prop.waitFor({state:'attached'});
      const line = await prop.getAttribute('data-line');
      if(await page.locator('.place-list').isVisible()) await click('.place-list-item[data-line="'+line+'"]');
      else await click(selector);
    };
    const choose=station=>click('[data-station='+station+']');
    const pageIs=async section=>{
      await page.locator('.hall-room[open][data-section='+section+']').waitFor();
      // The view that is left lies over the one that comes for the time of the move.
      await page.locator('.hall-gone').waitFor({state:'detached'});
    };
    const back=async()=>{
      // Stepping out of the hall, not back into it: the room fades (engine/shade.ts) before the place takes over.
      const out=await page.locator('.hall-room[open]:is([data-section=overview],[data-section=feedback])').count();
      await click('.hall-room .lived-leave');
      if(out)await page.locator('.hall-room').waitFor({state:'detached'});
    };
    const deskButton='.hall-room .hall-record';
    const pack='.hall-room[data-section=rack] .lived-choices button:last-child';
    // A gesture is as many presses on its line as it has arrows.
    const gesture=async selector=>{
      for(let n=Number(await page.locator(selector).getAttribute('data-steps'));n>0;n--)await click(selector);
    };
    const colours=['Red','Green','Yellow','Blue'];
    const lens=i=>page.locator('.hall-lens').nth(i-1).click();
    const alight=()=>page.locator('.hall-room .hall-light:not(.is-out)').count();
    const status=()=>text('.hall-room .lived-note[role=status]');
    const clock=()=>text('.hall-clock');
    const warning=()=>text('.hall-warning');
    const levels=async values=>{
      for(const [index,value] of values.entries()) {
        const input=page.locator('.hall-range').nth(index);
        await input.press('Home');
        for(let n=0;n<value;n++)await input.press('ArrowUp');
        assert.equal(await input.inputValue(),String(value));
      }
    };
    const flag=async key=>(await save()).flags['epic.band.'+key];
    const layout=async name=>{
      // A paper is measured once it has come, not on its way.
      await page.locator('.hall-room[open]').evaluate(root=>Promise.all(root.getAnimations({subtree:true})
        .filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))));
      const problems=await page.locator('.hall-room[open]').evaluate(root=>{
        const issues=[];
        const rect=n=>n.getBoundingClientRect();
        const all=[root,...root.querySelectorAll('header, .hall-budget, .lived-story, .lived-picture, button, input, p, .hall-sequence, .hall-clock, .hall-poster')];
        // What is told and what is held never lie over one another.
        const told=root.querySelector('.lived-note').getBoundingClientRect().top;
        for(const node of all){
          const box=rect(node), tag=node.className||node.tagName;
          // The painting may run a little past the sides of the screen, and what can be gone to in it.
          if(!node.matches('.room-point')&&(box.x<-.5||box.y<-.5||box.right>innerWidth+.5||box.bottom>innerHeight+.5))
            issues.push([tag,'outside',box.toJSON()]);
          if(node.closest('[inert]'))continue;
          if(node.matches('input,button')){
            if(box.width<43.9||box.height<43.9)issues.push([tag,'small',box.width,box.height]);
            const top=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
            // A fader's own control is under its painted cap: the hand takes the cap.
            if(!node.disabled&&!(node.matches('input')?top?.matches('.hall-grip'):node.contains(top)))issues.push([tag,'covered',top?.className]);
          }
          if(node.matches('.hall-poster')&&box.bottom>told)issues.push([tag,'under the story',box.bottom-told]);
          // On the back of the poster, the list and the slip pinned under it: askew, and the pink corner sticks out.
          if(node.matches('.hall-sequence, .hall-folded')){
            const sheet=rect(node.closest('.hall-poster'));
            if(box.x<sheet.x||box.right>sheet.right||box.y<sheet.y||box.bottom>sheet.bottom)issues.push([tag,'off the sheet']);
          }else if(!node.matches('.lived-picture, .room-point')&&(node.scrollWidth>node.clientWidth+1||node.scrollHeight>node.clientHeight+1))
            issues.push([tag,'overflow',node.scrollWidth-node.clientWidth,node.scrollHeight-node.clientHeight]);
        }
        return issues;
      });
      if(problems.length)errors.push([lang,name,page.viewportSize().width,problems]);
    };
    const hall=()=>inspect('[data-hall=door]');
    const views=async name=>{
      for(const size of layouts){
        await resize(size);
        await layout(name);
        if([1024,1280].includes(size[0]))await shot(name);
      }
      await resize([width,height]);
    };
    try {
      await enter();
      await hall();
      await views('overview');
      const baseline=heard?await page.evaluate(()=>window.loops.length):0;
      await choose('mix');
      await pageIs('mix');
      assert.ok((await clock()).endsWith(clockLabel(.5)));
      await views('desk');
      // In a flat window the desk leaves a margin on both sides: it goes into the dark there, and ends on no line.
      await resize([1536,730]);
      const [margin,soft]=await page.locator('.hall-console .room-board').evaluate(board=>
        [board.getBoundingClientRect().left,parseFloat(getComputedStyle(board,'::before').backgroundSize)]);
      assert.ok(margin>60&&soft>40,'a bare edge beside the desk '+JSON.stringify({margin,soft}));
      await resize([width,height]);
      if (heard) {
        await page.waitForFunction(n=>window.loops.length>=n+3,baseline);
        const starts=await page.evaluate(()=>window.loops.slice(-3).map(track=>track.at));
        assert.equal(new Set(starts).size,1,'stems started apart');
        // The painted cap follows the hand along its slot, and its needle goes with it.
        const first=page.locator('.hall-range').first();
        const r=await first.boundingBox();
        const unit=(await page.locator('.hall-desk').boundingBox()).width/1680;
        const needle=()=>page.locator('.hall-needle').first().getAttribute('x2').then(Number);
        const rest=await needle();
        await page.mouse.move(r.x+r.width/2,r.y+r.height/2);
        await page.mouse.down();
        await page.mouse.move(r.x+r.width/2-108*unit,r.y+r.height/2-114*unit,{steps:10});
        await page.mouse.up();
        assert.equal(await first.inputValue(),'5');
        await page.waitForFunction(x=>Number(document.querySelector('.hall-needle').getAttribute('x2'))>x+60,rest);
      }
      await levels([1,2,4]);
      await click(deskButton);
      assert.match(await status(),/Aucun temps perdu|No time lost/i);
      assert.equal((await save()).hoursLeft,travel+.75);
      const before=heard?await page.evaluate(()=>window.music.length):0;
      await page.keyboard.press('Escape');
      await pageIs('overview');
      if(heard){
        await page.waitForFunction(n=>window.loops.slice(n,n+3).every(track=>track.ended),baseline);
        await page.waitForFunction(n=>window.music.slice(n).some(({url,gain,context,from,ended})=>
          !ended&&/mus_day/.test(url)&&context.state==='running'&&context.currentTime>from&&gain.value>0),before);
        console.log(lang,'three synchronized stems, stopped and daytime music restored');
      }
      await choose('mix');
      assert.equal(await page.locator('.hall-range').first().inputValue(),'1');
      await levels([3,2,4]);
      assert.equal(await page.locator('.hall-range.at-mark').count(),3);
      assert.match(await page.locator('.hall-range').first().getAttribute('aria-valuetext'),/trait|mark/);
      await shot('balanced');
      await click(deskButton);
      await pageIs('take');
      assert.equal(await flag('mix'),4);
      assert.equal((await save()).hoursLeft,travel+.5);
      await views('take');
      await back();
      // The keyboard is back on the thing it came from.
      assert.equal(await page.evaluate(()=>document.activeElement.dataset.station),'mix');
      await choose('rack');
      assert.ok((await clock()).endsWith(clockLabel(0)));
      assert.match(await warning(),/30 min/);
      if(lang==='en')assert.deepEqual(await page.locator('.hall-lens').evaluateAll(list=>list.map(n=>n.getAttribute('aria-label'))),colours);
      await lens(3);
      await lens(2);
      assert.equal(await page.locator('.hall-lens.lit').count(),0);
      assert.equal(await alight(),0);
      assert.match(await status(),/relais|relay/i);
      await lens(3);
      assert.equal(await page.locator('.hall-lens.lit').count(),1);
      // Up to the poster, over on its back, and to the lamps again, by the arrows alone.
      await page.keyboard.press('ArrowUp');
      await pageIs('poster');
      assert.equal(await flag('poster'),4);
      await views('poster');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await page.locator('.hall-sequence li').count(),4);
      await views('order');
      await page.keyboard.press('ArrowRight');
      await pageIs('rack');
      assert.equal(await page.locator('.hall-lens.lit').count(),1);
      await views('test');
      await lens(1);
      await page.locator('.hall-lens').nth(3).press('Enter');
      await lens(2);
      assert.equal(await alight(),4);
      assert.ok(await page.locator(pack).isEnabled());
      await views('ready');
      await gesture(pack);
      await pageIs('packed');
      await views('packed');
      assert.equal(await flag('lights'),4);
      assert.equal((await save()).hoursLeft,travel);
      await back();
      await views('cleared');
      assert.equal(await page.locator('.room-point').count(),2);
      assert.equal(await page.locator('[data-station=rack]').count(),0);
      await back();
      assert.match(await text('.loc-leave button small'),/19:00/);
      assert.match(await text('.return-aim'),/30 min/);
      await enter();
      await hall();
      assert.equal(await page.locator('[data-station=rack]').count(),0);
      await choose('mix');
      assert.ok(await page.locator(deskButton).isEnabled());
      await click(deskButton);
      await pageIs('take');
      assert.equal((await save()).hoursLeft,travel);
      await back();
      await back();
      console.log(lang,'rehearsal, lighting order, interruptions and free replay OK');

      // One minute short, including a deliberate red take.
      await enter(visit({free:29}));
      await hall();
      await choose('rack');
      assert.match(await warning(),/1 min/);
      for(const i of [3,1,4,2])await lens(i);
      assert.ok(await page.locator(pack).isDisabled());
      await back();
      await choose('mix');
      await levels([5,2,4]);
      assert.ok(await page.locator(deskButton).isDisabled());
      assert.match(await warning(),/1 min/);
      assert.equal(await flag('lights'),undefined);
      assert.equal(await flag('feedback'),undefined);
      assert.equal(streetNoise(await save()),0);
      await views('short');
      const risky=visit({free:30});
      risky.yard.barricades.portail.hp=1;
      await enter(risky);
      await hall();
      await choose('mix');
      await levels([5,2,4]);
      assert.match(await warning(),/réparer|repair/i);
      assert.match(await status(),/Larsen|feedback/i);
      await views('red');
      await click(deskButton);
      await pageIs('feedback');
      const loud=await save();
      assert.equal(loud.hoursLeft,travel);
      assert.equal(streetNoise(loud),1);
      assert.equal(loud.outing.quiet,false);
      assert.equal(await flag('feedback'),4);
      assert.equal(await flag('mix'),undefined);
      await views('feedback');
      await back();
      await enter();
      await page.locator('[data-hall=door]:disabled').waitFor({state:'attached'});
      assert.match(await page.locator('[data-hall=door]').getAttribute('aria-label'),/Larsen|feedback/i);
      assert.match(await text('.loc-leave button small'),/19:00/);
      console.log(lang,'dusk, blocked costs, feedback, noise and locked hall on reload OK');
    } catch (error) {
      await shot('failed');
      console.error((await page.locator('body').innerText()).slice(-450),JSON.stringify(errors.slice(0,5)));
      throw error;
    } finally {await page.close();}
  }
  if(errors.length)console.error(errors.length,JSON.stringify(errors.slice(0,6)));
  assert.deepEqual(errors,[]);
} finally {await browser.close(); await server?.close();}
