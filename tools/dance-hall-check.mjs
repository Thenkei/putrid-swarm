// node --import tsx tools/dance-hall-check.mjs [URL or path to a built game] [capture directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { newCampaign, travelTo, clockLabel } from '../src/core/game.ts';
import { LOCATIONS } from '../src/core/data/locations.ts';
import { streetNoise } from '../src/core/street-noise.ts';
const [path, dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const host = '127.0.0.1';
const server = !path || path === 'dev' ? await createServer({server:{host,port:4972,hmr:false,open:false}})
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
const layouts=[[320,568],[390,844],[480,320],[568,320],[740,360],[844,390],[768,1024],[1024,768],[1280,720]];
try {
  for (const [lang,phone] of [['fr',true],['en',false]]) {
    const [width,height] = phone ? [390,844] : [1280,720];
    const page = await browser.newPage({viewport:{width,height},hasTouch:phone,isMobile:phone,reducedMotion:phone?'reduce':'no-preference'});
    page.setDefaultTimeout(12000);
    page.on('pageerror', e=>errors.push(e.message));
    await page.addInitScript(({lang,home})=>{
      const key='putrid-swarm.save.v1';
      if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(home));
      for (const [k,v] of Object.entries({lang,coach:'1',sound:lang==='fr'?'off':'on',volume:'0.01',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
    },{lang,home});
    if(!phone)await page.addInitScript(()=>{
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
      const play=HTMLMediaElement.prototype.play;
      window.music=[];
      HTMLMediaElement.prototype.play=function(...args){
        if(!window.music.includes(this))window.music.push(this);
        return play.apply(this,args);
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
    const pageIs=section=>page.locator('.hall-room[open] [data-section='+section+']').waitFor();
    const back=async()=>{
      await click('.hall-room .band-exit');
      if(!await page.locator('.hall-room[open]').count())await page.locator('.hall-room').waitFor({state:'detached'});
    };
    const deskButton='.hall-room .band-strips + button';
    const pack='.hall-room [data-section=rack] article > button:last-child';
    const lens=i=>click('.hall-lens:nth-of-type('+i+')');
    const status=()=>text('.hall-room p[role=status]');
    const clock=()=>text('.hall-clock');
    const warning=()=>text('.hall-warning');
    const levels=async values=>{
      for(const [index,value] of values.entries()) {
        const input=page.locator('.band-strips input').nth(index);
        if(phone){
          // The thumb is 18px across. Touch the actual track, including its high end.
          const box=await input.boundingBox();
          await input.tap({position:{x:9+(box.width-18)*value/5,y:box.height/2}});
        } else {
          await input.press('Home');
          for(let n=0;n<value;n++)await input.press('ArrowRight');
        }
        assert.equal(await input.inputValue(),String(value));
      }
    };
    const flag=async key=>(await save()).flags['epic.band.'+key];
    const layout=async name=>{
      const problems=await page.locator('.hall-room[open]').evaluate(root=>{
        const issues=[];
        const rect=n=>n.getBoundingClientRect();
        const all=[root,...root.querySelectorAll('header, .hall-budget, article, .hall-scene, button, input, p, .hall-sequence, .hall-clock')];
        for(const node of all){
          const box=rect(node), tag=node.className||node.tagName;
          if(box.x<-.5||box.y<-.5||box.right>innerWidth+.5||box.bottom>innerHeight+.5)
            issues.push([tag,'outside',box.toJSON()]);
          if(node.matches('input,button')){
            if(box.width<43.9||box.height<43.9)issues.push([tag,'small',box.width,box.height]);
            if(!node.disabled&&!node.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)))issues.push([tag,'covered']);
          }
          if(!node.matches('.hall-scene, .band-point')&&(node.scrollWidth>node.clientWidth+1||node.scrollHeight>node.clientHeight+1))
            issues.push([tag,'overflow',node.scrollWidth-node.clientWidth,node.scrollHeight-node.clientHeight]);
        }
        return issues;
      });
      if(problems.length)errors.push([lang,name,page.viewportSize().width,problems]);
    };
    const hall=()=>inspect('[data-hall=door]');
    const views=async name=>{
      for(const size of (phone?layouts:[layouts[8],layouts[0],layouts[2],layouts[4]])){
        await resize(size);
        await layout(name);
        if([320,390,480,1280].includes(size[0]))await shot(name);
      }
      await resize([width,height]);
    };
    try {
      await enter();
      await hall();
      await views('overview');
      const baseline=phone?0:await page.evaluate(()=>window.loops.length);
      await choose('mix');
      await pageIs('mix');
      assert.ok((await clock()).endsWith(clockLabel(.5)));
      await views('desk');
      if (!phone) {
        await page.waitForFunction(n=>window.loops.length>=n+3,baseline);
        const starts=await page.evaluate(()=>window.loops.slice(-3).map(track=>track.at));
        assert.equal(new Set(starts).size,1,'stems started apart');
        const first=page.locator('.band-strips input').first();
        const r=await first.boundingBox();
        await page.mouse.move(r.x+9,r.y+r.height/2);
        await page.mouse.down();
        await page.mouse.move(r.x+r.width-9,r.y+r.height/2,{steps:10});
        await page.mouse.up();
        assert.equal(await first.inputValue(),'5');
      }
      await levels([1,2,4]);
      await click(deskButton);
      assert.match(await status(),/Aucun temps perdu|No time lost/i);
      assert.equal((await save()).hoursLeft,travel+.75);
      await page.keyboard.press('Escape');
      await pageIs('overview');
      if(!phone){
        await page.waitForFunction(n=>window.loops.slice(n,n+3).every(track=>track.ended),baseline);
        await page.waitForFunction(()=>window.music.some(el=>!el.paused&&el.currentTime>0&&/mus_day/.test(el.src)));
        console.log(lang,'three synchronized stems, stopped and daytime music restored');
      }
      await choose('mix');
      assert.equal(await page.locator('.band-strips input').first().inputValue(),'1');
      await levels([3,2,4]);
      assert.equal(await page.locator('.band-strips .at-mark').count(),3);
      await shot('balanced');
      await click(deskButton);
      await pageIs('take');
      assert.equal(await flag('mix'),4);
      assert.equal((await save()).hoursLeft,travel+.5);
      await views('take');
      await back();
      await choose('rack');
      assert.ok((await clock()).endsWith(clockLabel(0)));
      assert.match(await warning(),/30 min/);
      await lens(3);
      await lens(2);
      assert.equal(await page.locator('.hall-lens.lit').count(),0);
      assert.match(await status(),/relais|relay/i);
      await lens(3);
      assert.equal(await page.locator('.hall-lens.lit').count(),1);
      await click('[data-section=rack] article > button:first-of-type');
      await pageIs('poster');
      assert.equal(await flag('poster'),4);
      await views('poster');
      await click('[data-section=poster] .poster-actions button:first-child');
      assert.equal(await page.locator('.hall-lens.lit').count(),1);
      await views('test');
      await lens(1);
      await click('.band-lamps button:nth-child(4)');
      await lens(2);
      assert.equal(await page.locator('.band-spill span').count(),4);
      assert.ok(await page.locator(pack).isEnabled());
      await views('ready');
      await click(pack);
      await pageIs('packed');
      await views('packed');
      assert.equal(await flag('lights'),4);
      assert.equal((await save()).hoursLeft,travel);
      await back();
      await views('cleared');
      assert.equal(await page.locator('.hall-targets button').count(),1);
      await back();
      assert.match(await text('.loc-leave button small'),/19:00/);
      assert.match(await text('.return-aim'),/30 min/);
      await enter();
      await hall();
      await choose('rack');
      await pageIs('packed');
      await back();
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
