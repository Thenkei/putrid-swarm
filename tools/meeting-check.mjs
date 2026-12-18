// Fresh Vite server: node tools/meeting-check.mjs URL [capture directory]
import { execFileSync } from 'node:child_process';
const fixtures=JSON.parse(execFileSync(process.execPath,['--import','tsx','tools/encounter-saves.ts'],{encoding:'utf8'}));
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch } from './browser.mjs';

const [url, dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const browser = await launch();
const errors = [];
try {
  const page = await browser.newPage({viewport:{width:844,height:390}, isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(12000);
  page.on('pageerror', e=>errors.push(e.message));
  await page.addInitScript(()=>{
    for (const [k,v] of Object.entries({lang:'fr',coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
  });
  const tap = selector=>page.locator(selector).tap();
  const shot = async name=>{ if(dir) await page.screenshot({path:dir+'/'+name+'.png'}); };
  await page.goto(url);
  await tap('.gate button');
  await page.waitForFunction(()=>window.__app && !window.__app.pendingScene && !document.querySelector('.loading'),null,{timeout:90000});


  const resize=async (width,height)=>{
    await page.setViewportSize({width,height});
    await page.waitForTimeout(120);
  };
  async function meet(which='dispute',lang='fr',patch={}) {
    const choices=await page.evaluate(async ({save,lang,patch})=>{
      const {setLang}=await import('/src/engine/i18n.ts');
      const {deserialize}=await import('/src/core/save.ts');
      const {LocationScene}=await import('/src/scenes/location.ts');
      const {AmbushScene}=await import('/src/scenes/encounter.ts');
      const {choicesOf}=await import('/src/core/encounters.ts');
      setLang(lang);
      const app=window.__app, base=deserialize(save);
      if(!base?.encounter) throw Error('missing encounter '+save.slice(0,200));
      const {target, ...extra}=patch;
      app.state={...base,flags:{...base.flags,'epic.familySeen':1},...extra,
        outing:target===undefined ? base.outing : {...base.outing,yardMinutes:target}};
      app.swap(base.where==='road'?new AmbushScene(app):new LocationScene(app,base.where,null));
      app.save();
      await document.fonts.ready;
      return choicesOf(app.state).map(c=>c.id);
    },{save:fixtures[which],lang,patch});
    await page.locator('.encounter').waitFor();
    await page.waitForTimeout(120);
    return choices;
  }

  const choose=id=>tap('[data-choice="'+id+'"]');
  const save=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
  const labels=async selector=>page.locator(selector).textContent();
  const widths=[[320,568],[360,740],[390,844],[600,900],[768,1024],[480,320],[568,320],[667,375],[844,390],[1024,768],[1280,720]];
  async function check(name,layouts=widths) {
    for(const [w,h] of layouts) {
      await resize(w,h);
      const issues=await page.evaluate(()=>{
        const card=document.querySelector('.encounter'), bad=[];
        const compact=innerWidth<=1100;
        for(const n of card.querySelectorAll('.body,.choice,.pay-row,.pay,.meeting-return,.meeting-cargo,.actions,.appraisal-bids,.camper-pocket,.washers,button')) {
          const r=n.getBoundingClientRect();
          if(!r.height) continue;
          if(n.scrollWidth>n.clientWidth+1) bad.push(n.className+' overflow '+[n.scrollWidth,n.clientWidth]);
          if (r.left< -1 || r.right>innerWidth+1) bad.push(n.className+' off edge');
          if (compact && n.matches('button') && r.height<43.9) bad.push('short '+n.className+' '+r.height);
          if(n.matches('.body,.meeting-return,.pay,.camper-pocket,.washers,.pay + .actions,.washers + .actions') && (r.top< -1 || r.bottom>innerHeight+1)) {
            bad.push(n.className+' clipped '+[r.top,r.bottom,innerHeight]);
          }
          if(n.matches('.pay') && r.height<44) bad.push('short pay list');
        }
        return bad;
      });
      if(issues.length||[390,844,480,1280].includes(w)) await shot(name+'-'+w);
      if(issues.length) {
        failures.push(name+'-'+w+' '+issues.join(', '));
        console.error(failures.at(-1));
      }
    }
  }
  const failures=[];
  for(const lang of ['fr','en']) {
    await meet('dispute',lang,{target:615});
    await check(lang+'-shop');
    assert.match(await labels('[data-choice="share"] .choice-return'),/08:45/);
    assert.ok(await page.locator('[data-choice="play"] .choice-return.late').count());
    assert.ok(await page.locator('[data-choice="trade"]').isDisabled());
    await resize(844,390);
    await tap('.meeting-jump');
    assert.ok(await page.locator('.choices button:first-child:focus').count());
    assert.ok(await page.locator('.encounter .body').evaluate(body=>body.scrollTop>0));
    await shot(lang+'-choices');
    await resize(390,844);
    await tap('.encounter .actions button');
    await tap('.place-list-item.is-held');
    await choose('appraise');
    await check(lang+'-radio');
    await resize(480,320);
    await page.locator('.appraisal-bids button').first().tap();
    assert.match(await labels('.meeting-time'),/09:00/);
    await check(lang+'-result',[[320,568],[480,320],[844,390]]);
    await tap('.encounter .actions button');
    await page.locator('.place-list-item').first().waitFor();
    await meet('camper',lang);
    await check(lang+'-camper');
    await meet('van',lang,{target:240});
    await check(lang+'-van');
    await resize(390,844);
    await choose('pay');
    await check(lang+'-pay');
    assert.ok(await page.locator('.pay-refused').count());
    await page.keyboard.press('Escape');
    await page.locator('[data-choice="pay"]:focus').waitFor();
    await choose('defend');
    await check(lang+'-fight');
    await resize(320,568);
    await choose('yield');
    await tap('.encounter .actions .btn-primary');
    await tap('.travel-skip');
    await page.locator('.take-car').waitFor();
    console.log(lang,'shop, radio, camper, road, payment, fight');
  }
  await resize(390,844);
  await meet('dispute');
  await choose('play');
  await check('plank');
  for(const [w,h] of [[320,568],[480,320],[844,390]]){
    await resize(w,h);
    await page.locator('.encounter .btn-primary:enabled').waitFor();
    if(w===320) await tap('.washers canvas');
    else if(w===480) await tap('.encounter .btn-primary');
    else await page.keyboard.press('Space');
  }
  await page.locator('.encounter .washers').waitFor({state:'detached'});
  assert.match(await labels('.meeting-time'),/09:00/);
  console.log('Three washer throws through rotation OK');

  await resize(480,320);
  await meet('committee','fr',{flags:{'epic.loaded':1},target:240});
  const paymentPage=async ()=>{
    await choose('pay');
    await page.locator('.pay').waitFor();
  };
  const adjust=(id,by)=>tap('[data-pay-adjust="'+id+':'+by+'"]');
  const chips=()=>page.locator('.meeting-cargo [data-resource]').evaluateAll(nodes=>
    Object.fromEntries(nodes.map(n=>[n.dataset.resource,Number(n.dataset.amount)])));
  const confirm='.pay + .actions .btn-primary';
  const base=await save();
  assert.equal(base.where,'road');
  assert.equal(base.encounter.toll,4);
  await paymentPage();
  assert.deepEqual(await chips(),{wood:1,scrap:1,springs:1,wire:1,battery:1});
  await adjust('wood',-1);
  assert.ok(await page.locator(confirm).isDisabled());
  await adjust('battery',1);
  assert.ok(await page.locator(confirm).isEnabled());
  assert.deepEqual(await chips(),{wood:2,scrap:1,springs:1,wire:1,battery:0});
  assert.deepEqual(await save(),base);
  await tap('.pay + .actions button:first-child');
  assert.deepEqual(await save(),base);
  await paymentPage();
  assert.deepEqual(await chips(),{wood:1,scrap:1,springs:1,wire:1,battery:1});
  await resize(844,390);
  await adjust('wood',-1);
  await adjust('battery',1);
  const kept=await chips();
  await shot('moped-payment');
  assert.ok(await page.locator('.pay').evaluate(node=>node.scrollHeight<=node.clientHeight+1));
  await tap(confirm);
  const paid=await save();
  assert.equal(paid.encounter,null);
  assert.deepEqual(paid.outing.trunk,{wood:4,scrap:2,springs:2,wire:2,battery:1});
  assert.equal(paid.hoursLeft,base.hoursLeft);
  await tap('.encounter .actions .btn-primary');
  await tap('.travel-skip');
  await page.locator('.take-car').waitFor();
  const home=await save();
  assert.equal(home.where,'home');
  for(const [id,n] of Object.entries(kept)) assert.equal(home.inventory[id],base.inventory[id]+n);
  console.log('Adjusted offer, cancel, rotation, confirmation and actual moped delivery OK');
  assert.deepEqual(errors,[]);
  assert.deepEqual(failures,[]);
} finally { await browser.close(); }
