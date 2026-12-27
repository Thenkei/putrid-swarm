// node tools/meeting-gestures-check.mjs [screenshots directory]
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launch } from './browser.mjs';

const dir = process.argv[2];
if (dir) await mkdir(dir, {recursive:true});
const saves = JSON.parse(execFileSync(process.execPath,['--import','tsx','tools/encounter-saves.ts'],{encoding:'utf8'}));
const server = await createServer({ server: { host:'127.0.0.1', port:4947, strictPort:true, hmr:false, open:false } });
await server.listen();
const browser = await launch();
const errors = [];

async function run(lang, width, height, reducedMotion) {
  const page = await browser.newPage({ viewport:{width,height}, reducedMotion });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.text().includes('[app] frame failed')) errors.push(m.text()); });
  page.setDefaultTimeout(10000);
  await page.addInitScript(lang => {
    for (const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang})) localStorage.setItem('putrid-swarm.'+k,v);
  },lang);
  const card = page.locator('.meeting .card.met');
  const clock = card.locator('.meeting-time b');
  const reply = id => card.locator('[data-choice="'+id+'"]');
  const shot = async label => {
    if (!dir) return;
    await page.waitForTimeout(330);
    await page.screenshot({path:dir+'/'+lang+'-'+label+'.png'});
  };
  const save = () => page.evaluate(() => JSON.stringify(window.__app.state));
  const meet = async (id, patch={}) => {
    await page.mouse.move(1,1);
    await page.evaluate(async ({save,patch}) => {
      const {deserialize} = await import('/src/core/save.ts');
      const {LocationScene} = await import('/src/scenes/location.ts');
      const {AmbushScene} = await import('/src/scenes/encounter.ts');
      const app = window.__app, base = deserialize(save);
      app.state = {...base,flags:{...base.flags,'epic.familySeen':1},...patch};
      app.swap(base.where==='road'?new AmbushScene(app):new LocationScene(app,base.where,null));
      await document.fonts.ready;
    },{save:saves[id],patch});
    await card.locator('.choices').waitFor();
    await card.locator('.meeting-face').evaluate(img=>img.decode());
    await page.waitForTimeout(280);
    const bad = await card.locator('.meeting-figure,.meeting-witness,.meeting-lot,.body,.choice,.meeting-return').evaluateAll(nodes =>
      nodes.filter(node => {
        const r = node.getBoundingClientRect();
        return r.width < 1 || r.height < 1 || r.left < -1 || r.right > innerWidth+1 || r.top < -1 || r.bottom > innerHeight+1
          || (node.matches('.choice,.meeting-return') && node.scrollWidth > node.clientWidth+1);
      }).map(node=>[node.className,node.getBoundingClientRect().toJSON()]));
    assert.deepEqual(bad,[],lang+' '+id+' layout '+JSON.stringify(bad));
  };
  const gesture = async (id, selector) => {
    await card.focus();
    const before = await save();
    const original = await clock.innerText();
    await reply(id).hover();
    assert.equal(await card.getAttribute('data-reply'), id);
    const forecast = reply(id).locator('.choice-return');
    if (await forecast.count()) assert.equal(await clock.innerText(),await forecast.innerText());
    if (selector) assert.equal(await card.locator(selector).evaluate(node=>getComputedStyle(node).opacity),'1');
    await page.mouse.move(1,1);
    assert.equal(await clock.innerText(),original);
    await reply(id).focus();
    assert.equal(await card.getAttribute('data-reply'),id);
    assert.equal(await save(),before);
    if (reducedMotion==='reduce') assert.equal(await card.evaluate(node=>node.getAnimations({subtree:true}).length),0);
    await shot(id+'-'+await card.getAttribute('data-speaker'));
  };
  try {
    await page.goto(server.resolvedUrls.local[0],{timeout:60000});
    await page.waitForFunction(()=>window.__app && !window.__app.pendingScene && !document.querySelector('.loading'),null,{timeout:90000});
    await meet('dispute');
    assert.equal(await card.locator('.tin-washer').count(),3);
    await gesture('play','.spec-glint');
    await gesture('share');
    assert.equal(await card.locator('[data-side=hugo]').count(),2);
    await reply('trade').hover();
    assert.equal(await card.getAttribute('data-reply'),'');
    await reply('share').click();
    await card.locator('[data-transfer=gained]').waitFor();
    await meet('dispute',{people:{dealer:{standing:'owes',met:1,fought:false}},springReceipt:'held'});
    await gesture('favor');
    await gesture('showReceipt');
    await meet('camper',{flags:{'camper:pocketDay':3,'epic.familySeen':1}});
    await gesture('share','path.camper-ink');
    await meet('camper',{people:{camper:{standing:'grudge',met:1,fought:true}}});
    await gesture('threaten','.lamp-glint');
    assert.equal(await card.locator('.camper-ink').count(),0);
    for (const id of ['committee','van']) {
      await meet(id);
      assert.equal(await card.locator('.meeting-witness').getAttribute('data-standing'),id==='van'?'grudge':'owes');
      if (id==='committee') {
        assert.equal(await card.locator('.toll-mark').count(),4);
        await gesture('favor');
      }
      await gesture('detour');
      await gesture('bargain');
      await reply('bargain').click();
      await page.locator('.meeting [data-outcome=bargained]').waitFor();
      await shot('bargain-result-'+id);
      await meet(id);
      await reply('pay').click();
      await card.locator('.pay').waitFor();
      await shot('pay-'+id);
      if (id==='committee') {
        const before = await save();
        await card.locator('[data-pay-adjust$=":-1"]:enabled').first().click();
        assert.equal(await card.locator('.toll-mark.missing').count(),1);
        assert.equal(await save(),before);
      }
      await page.keyboard.press('Escape');
      await reply('defend').click();
      await gesture('grab');
    }
    await meet('committee',{encounter:{...JSON.parse(saves.committee).encounter,member:null}});
    assert.equal(await card.locator('.meeting-witness').count(),0);
    await meet('committee',{day:7,hoursLeft:9});
    const snapshot = await save();
    await reply('detour').click();
    await page.locator('.convoy-choice[open]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.convoy-choice').waitFor({state:'detached'});
    assert.equal(await save(), snapshot);
    await reply('detour').click();
    await page.locator('.convoy-choice .btn:last-child').click();
    assert.ok(JSON.parse(await save()).hoursLeft < 9);
    assert.deepEqual(errors,[]);
    console.log(lang,width,height,'four encounters, previous standings, offers, gestures, keyboard, costs and combat OK');
  } catch (e) {
    await shot('error');
    throw e;
  } finally { await page.close(); }
}

try {
  await run('fr',1280,720,'no-preference');
  await run('en',1920,1080,'reduce');
} finally { await browser.close(); await server.close(); }
