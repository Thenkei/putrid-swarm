// node --import tsx tools/toll-check.mjs [dev | URL | extracted game] [shots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { leaveLocation, newCampaign, travelTo } from '../src/core/game.ts';
import { NO_STOCK } from '../src/core/encounters.ts';

const [path, dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const host = '127.0.0.1';
const server = !path || path === 'dev' ? await createServer({server:{host,port:4964,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const key = 'putrid-swarm.save.v1';
const sizes = [[390,844],[320,568],[768,1024],[1024,768],[480,320],[568,320],[844,390],[1280,720]];

async function visit(lang,touch) {
  const viewport=touch?{width:390,height:844}:{width:1280,height:720};
  const page=await browser.newPage({viewport,hasTouch:touch,isMobile:touch,reducedMotion:touch?'reduce':'no-preference'});
  page.setDefaultTimeout(13000);
  page.on('pageerror', e=>errors.push(e.message));
  const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const click=locator=>touch?locator.tap():locator.click();
  const act=selector=>click(page.locator(selector));
  const see=selector=>page.locator(selector).waitFor();
  const shot=async label=>{if(dir) await page.screenshot({path:dir+'/'+lang+'-'+label+'.png'});};

  const base=newCampaign(7);
  const damaged={...base,day:2,inventory:NO_STOCK,yard:{...base.yard,houseHp:base.yard.houseHp-10}};
  const road=moped=>leaveLocation({...damaged,where:'grocery',hoursLeft:1.5,
    flags:{...base.flags,'epic.loaded':moped?1:0},
    outing:{to:'grocery',parted:NO_STOCK,major:false,quiet:true,marks:[],yardMinutes:45,
      trunk:{...NO_STOCK,...(moped?{wood:4,scrap:6,springs:1,wire:2,battery:1}:{wood:2,scrap:5})}},
  }).value.state;
  await page.addInitScript(({key,lang,start})=>{
    if(!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(start));
    for (const [k,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
  },{key,lang,start:road(true)});
  const resume=async state=>{
    if(!page.url().startsWith('http')) await page.goto(url);
    else {
      if(state) await page.evaluate(({state,key})=>localStorage.setItem(key,JSON.stringify(state)),{state,key});
      await page.reload();
    }
    if(touch) await act('.gate button');
    await act('[data-menu-item=continue]');
    await see('.choices');
    await page.waitForTimeout(380);
  };
  const geometry=async (label,all=touch)=>{
    for(const [width,height] of all?sizes:[[1280,720]]) {
      await page.setViewportSize({width,height});
      await page.waitForTimeout(130);
      const issues=await page.evaluate(()=>{
        const issues=[];
        const r=n=>n.getBoundingClientRect();
        const intersects=(a,b)=>a.top<b.bottom-1&&b.top<a.bottom-1&&a.left<b.right-1&&b.left<a.right-1;
        const summary=r(document.querySelector('.meeting-return'));
        const body=r(document.querySelector('.meeting .body'));
        if(intersects(summary,body)) issues.push(['overlap',summary.toJSON(),body.toJSON()]);
        for(const node of document.querySelectorAll('.meeting-return,.meeting-work,.meeting .body,.meeting .choice,.pay-items,.pay,.work-offer,.pay-row,.pay + .actions button,.work-balance,.net-delivery')) {
          const box=r(node);
          if(!box.width||getComputedStyle(node).visibility==='hidden')continue;
          if(box.left< -1||box.right>innerWidth+1||node.scrollWidth>node.clientWidth+1)issues.push([node.className,'width',node.scrollWidth,node.clientWidth]);
          if(node.matches('.meeting-return,.work-offer,.pay + .actions button,.pay-items,.pay,.body')&&(box.top< -1||box.bottom>innerHeight+1))
            issues.push([node.className,'outside',box.toJSON()]);
          if(node.matches('button,.pay')&&box.height<43.9)issues.push([node.className,'short',box.height]);
          if(node.matches('.work-offer,.pay + .actions button')&&!node.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)))
            issues.push(['untappable',node.className]);
        }
        return issues;
      });
      await shot(label+'-'+width);
      assert.deepEqual(issues,[],lang+' '+label+' '+width+' '+JSON.stringify(issues));
    }
    await page.setViewportSize(viewport);
  };
  const offer='.work-offer';
  const pay='[data-choice=pay]';
  const confirm='.pay + .actions .btn-primary';
  const chips=(source='.meeting-cargo')=>page.locator(source+' [data-resource]').evaluateAll(nodes=>
    Object.fromEntries(nodes.map(n=>[n.dataset.resource,Number(n.dataset.amount)])));
  const adjust=(id,n)=>act('[data-pay-adjust="'+id+':'+n+'"]');
  const finish=async()=>{
    const kept=await chips();
    await act(confirm);
    await act('.encounter .actions .btn-primary');
    await act('.travel-skip');
    await see('.take-car');
    assert.deepEqual((await read()).inventory,kept);
    if(!touch) await act('.yard-home[aria-expanded=false]');
    await act(touch?'.build-panel .repairs-open':'#yard-management .repairs-open');
    await act('.repair-add');
    await act('.repair-accept');
    await page.locator('.repairs[open]').waitFor({state:'detached'});
    const home=await read();
    assert.equal(home.hoursLeft,0.25);
    assert.equal(home.yard.houseHp,base.yard.houseHp);
  };
  try {
    await resume();
    const untouched=await read();
    assert.match(await page.locator('[data-choice=detour] .work-balance').innerText(),/15 min/);
    assert.equal(await page.locator('[data-choice=defend] .work-balance').count(),0);
    await geometry('road');
    await act(pay);
    await see(offer);
    await geometry('default');
    assert.equal(await page.locator(offer+' [data-resource=wood]').getAttribute('data-amount'),'1');
    assert.equal((await chips()).wood,1);
    assert.deepEqual(await chips('.pay-items'),{wood:2,springs:1,battery:1});
    await act(offer);
    await geometry('protected');
    assert.deepEqual(await chips('.pay-items'),{scrap:2,springs:1,battery:1});
    assert.deepEqual(await chips(),{...NO_STOCK,wood:2,scrap:2,wire:1});
    assert.equal(await page.locator('.payment-balance .late').count(),0);
    await act(offer);
    assert.equal((await chips()).wood,1);
    await adjust('battery',-1);
    assert.ok(await page.locator(confirm).isDisabled());
    assert.match(await page.locator('.work-duration').innerText(),/30 min/);
    await adjust('wood',1);
    const custom=await chips();
    assert.equal(custom.wood,0);
    await act(offer);
    if(!touch) await page.keyboard.press('Enter');
    else await act(offer);
    assert.deepEqual(await chips(),custom);
    assert.deepEqual(await read(),untouched);
    await act(offer);
    await page.keyboard.press('Escape');
    await see(pay);
    assert.deepEqual(await read(),untouched);
    await act(pay);
    await act(offer);
    await resume();
    await act(pay);
    assert.equal((await chips()).wood,1);
    await act(offer);
    await finish();

    await resume(road(false));
    await act(pay);
    assert.equal(await page.locator(offer+' [data-resource=wood]').getAttribute('data-amount'),'2');
    await act(offer);
    await shot('planks');
    assert.deepEqual(await chips(),{...NO_STOCK,wood:2,scrap:2});
    await adjust('scrap',-1);
    await adjust('wood',1);
    await act(offer);
    assert.deepEqual(await chips(),{...NO_STOCK,wood:2,scrap:2});
    await finish();

    // A prior grudge and five odd amounts can put all five materials in
    // the offer. Keep the payment list usable even with a long repair bill.
    if(touch) {
      const loaded=road(true);
      const devices=['spikes','floodlight'].map((type,i)=>({type,x:3+i,y:10,hp:0,broken:true,id:90+i,facing:0}));
      const full={...loaded,encounter:{...loaded.encounter,toll:5},
        yard:{...loaded.yard,houseHp:1,devices,nextDeviceId:92},
        outing:{...loaded.outing,trunk:{wood:3,scrap:3,springs:1,wire:1,battery:1}}};
      await resume(full);
      await act(pay);
      assert.equal(await page.locator('.pay-items .res').count(),5);
      assert.equal(await page.locator('.work-balance .res').count(),5);
      await geometry('five');
      assert.ok(await page.locator(offer).isHidden());
      await act('.pay + .actions button:first-child');
    }
    const shop=travelTo({...base,totals:{...base.totals,searches:2}},'hardware').value.state;
    await resume({...shop,inventory:NO_STOCK,yard:damaged.yard,flags:{...shop.flags,'epic.loaded':1},
      outing:{...shop.outing,trunk:{...NO_STOCK,wood:4,scrap:1}}});
    const trade='[data-choice=trade]';
    assert.equal(await page.locator(trade+' .net-delivery [data-resource=wood]').getAttribute('data-amount'),'−2');
    assert.equal(await page.locator(trade+' .work-balance [data-resource=wood]').getAttribute('data-amount'),'2');
    assert.equal(await page.locator('[data-choice=threaten] .net-delivery').count(),0);
    await geometry('shop');
    await act(trade);
    assert.deepEqual((await read()).outing.trunk,{...NO_STOCK,wood:1,scrap:2,springs:3});
    console.log(lang,touch?'touch':'mouse','offer, undo, reload, detour, unloading, repairs and trade OK');
  } finally {
    if(dir) await shot('end');
    await page.close();
  }
}
try {
  await visit('fr',true);
  await visit('en',false);
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  if(server) await server.close();
}
