// node --import tsx tools/seals-check.mjs [URL or path to a built game] [capture directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { openRings } from './lock-hands.mjs';
import { newCampaign, travelTo, visitKeyFor } from '../src/core/game.ts';
import { rackParcels, registerRead, rackPlace, registerDigit, receiptDigit, parcelBroken, wrongSeals } from '../src/core/crossbow-search.ts';
import { LOCATIONS } from '../src/core/data/locations.ts';
import { caseOpened, hasCrossbow, boltsLeft } from '../src/core/crossbow.ts';

const [path, dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const host = '127.0.0.1';
const server = !path || path === 'dev' ? await createServer({server:{host,port:4965,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];

const caseIndex = LOCATIONS.garage.spots.findIndex(spot=>spot.key==='crossbow');
function visit(id,day,{base=newCampaign(54),hoursLeft=6.5,receipt=false} = {}) {
  const away = {...base,day,hoursLeft,where:'home',phase:'day',outing:null,encounter:null};
  const trip = travelTo(away,id,240).value.state;
  const locations = receipt ? {...trip.locations,garage:{...trip.locations.garage,searched:[caseIndex]}} : trip.locations;
  const neighbor = LOCATIONS[id].neighbor;
  return {...trip,locations,flags:{...trip.flags,['met:'+neighbor+':'+day]:1},encounter:null,outing:{...trip.outing,major:true}};
}
const home = visit('garage',2);
const parcels = rackParcels(home.seed);
const right = parcels.findIndex(p=>p.content==='crossbow');
const wrong = parcels.map((_,i)=>i).filter(i=>i!==right);
const layouts = [[320,568],[390,844],[480,320],[568,320],[640,360],[844,390],[768,1024],[1024,768],[1280,720]];
try {
  for (const [lang,phone] of [['fr',true],['en',false]]) {
    const [width,height] = phone ? [390,844] : [1280,720];
    const page = await browser.newPage({viewport:{width,height},hasTouch:phone,isMobile:phone,reducedMotion:phone?'reduce':'no-preference'});
    page.setDefaultTimeout(16000);
    page.on('pageerror', e=>errors.push(e.message));
    await page.addInitScript(({lang,home})=>{
      const key='putrid-swarm.save.v1';
      if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(home));
      for (const [k,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
    },{lang,home});
    const save = ()=>page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
    const click = selector => phone ? page.locator(selector).tap() : page.locator(selector).click();
    const text = selector => page.locator(selector).innerText();
    const shot = async name => {
      if (dir) await page.screenshot({path:dir+'/'+lang+width+'-'+name+'.png'});
    };

    const resize = async ([width,height]) => {
      await page.setViewportSize({width,height});
      await page.waitForTimeout(100);
    };
    const dialog = '.seal-dialog[open]';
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
    const station = id => inspect('[data-seal="'+id+'"]');
    const views = async name => {
      for (const size of layouts) {
        await resize(size);
        const failures = await page.locator(dialog).evaluate(root => {
          const nodes = [root, ...root.querySelectorAll('h2, button:not([hidden],.seal-parcel), .seal-forecast:not(:empty), .seal-status, .crossbow-caption, .seal-counter, .seal-rack')];
          return nodes.flatMap(node => {
            const r = node.getBoundingClientRect();
            const button = node.matches('button');
            if (r.x < -1 || r.y < -1 || r.right > innerWidth+1 || r.bottom > innerHeight+1 ||
              (button && (r.height<43.9 || r.width<43.9 || !node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))) ||
              node.scrollHeight > node.clientHeight+1 || node.scrollWidth > node.clientWidth+1)
              return [[node.className || node.tagName, r.width, r.height, node.scrollWidth, node.scrollHeight]];
            return [];
          });
        });
        await shot(name+'-'+size[0]);
        if (failures.length) errors.push([name,lang,size,failures]);
      }
      await resize([width,height]);
    };

    const back = async () => {
      await click(dialog+' .seal-actions button:first-child');
      await page.locator(dialog).waitFor({state:'detached'});
    };
    const closePaper = async () => {
      await click('.seal-read .lived-leave');
      await page.locator('.seal-read').waitFor({state:'detached'});
    };
    const select = i => click('.seal-numbers button:nth-child('+(i+1)+')');
    // The gap the crossbow leaves on the rack, in the room (nothing glints there any more) and close up.
    const gapInRoom = async (place, seals) => {
      const rack = page.locator('.police-rack'), spot = page.locator('[data-seal=rack]');
      await spot.waitFor({state:'attached'});
      assert.equal(await rack.getAttribute('data-gap'), place===null ? null : String(place));
      assert.match(await spot.locator('.tag small').textContent(), seals);
      const marker = page.locator('.place-marker').nth(Number(await spot.getAttribute('data-line')));
      assert.equal(await marker.evaluate(node=>node.classList.contains('is-muted')), place!==null);
      // Under the hand the rack lights up as it is now: not where the parcel's head was.
      const heads = await page.locator('.place-shape').nth(Number(await spot.getAttribute('data-line'))).evaluate(path=>
        [[510,352],[535,357],[555,360],[575,364]].map(at=>path.isPointInFill(new DOMPoint(...at))));
      assert.deepEqual(heads, parcels.map((_,i)=>i!==place));
    };
    const gapUpClose = async place => {
      assert.equal(await page.locator('.seal-rack').getAttribute('data-gap'), place===null ? null : String(place));
      assert.deepEqual(await page.locator('.seal-parcel').evaluateAll(tags=>tags.map(tag=>tag.hidden)), parcels.map((_,i)=>i===place));
    };
    /** From now until the crossbow is up: the most of the room's light that comes through, 1 for a room with nothing over it. */
    const watchLight = () => page.evaluate(()=>{
      const alpha = colour => Number(colour.match(/[\d.]+/g)?.[3] ?? 1);
      window.mostLight = 0;
      const look = () => {
        let light = 1;
        for (const dialog of document.querySelectorAll('dialog[open]')) {
          const shade = getComputedStyle(dialog,'::backdrop');
          light *= 1-alpha(shade.backgroundColor)*Number(shade.opacity);
        }
        for (const shade of document.querySelectorAll('.lifted-shade')) {
          const style = getComputedStyle(shade);
          light *= 1-alpha(style.backgroundColor)*Number(style.opacity);
        }
        window.mostLight = Math.max(window.mostLight,light);
        if (!document.querySelector('.seal-counter[data-ready=true]')) requestAnimationFrame(look);
      };
      look();
    });
    const readClue = async source => {
      await click('.seal-clue[data-source='+source+']');
      const paper = '.seal-read .seal-'+source;
      await page.locator(paper).waitFor();
      const digits = await text(paper);
      assert.ok(digits.includes(source==='receipt' ? '▒'+receiptDigit(home.seed) : registerDigit(home.seed)+'▒'), digits);
      await closePaper();
    };
    const openCase = async () => {
      await inspect('[data-spot="'+caseIndex+'"]');
      await page.locator('.ring-stage').waitFor();
      await openRings(page);
      await page.locator('.crossbow-reveal').waitFor();
      await page.locator('.crossbow-art').evaluate(image=>image.decode());
    };

    await enter();
    await openCase();
    await views('case');
    await readClue('receipt');
    await back();
    const garage = await save();
    assert.ok(caseOpened(garage));
    assert.equal(boltsLeft(garage),3);
    const stationVisit = visit('police',3,{base:garage});
    await enter(stationVisit);
    await station('rack');
    assert.equal(await page.locator('.seal-clue').count(),1);
    assert.equal(await page.locator('[data-source=register]').count(),0);
    await back();
    await station('register');
    // The whole page is in sight in a window of a computer: no rest of it is offered. In a tiny one there is.
    await page.waitForTimeout(700);
    const stage = await page.locator('.seal-read .paper-stage').evaluate(n=>n.scrollHeight-n.clientHeight);
    assert.equal(await page.locator('.seal-read-more').isVisible(),stage>2,lang+' '+width+' rest of the page offered, '+stage+' px of it');
    await resize([480,320]);
    await page.locator('.seal-read-more').waitFor();
    await page.waitForTimeout(500);
    await shot('register');
    const reading = () => page.locator('.seal-read .paper-stage').evaluate(n=>n.scrollTop);
    await click('.seal-read-more');
    assert.ok(await reading()>0);
    await shot('register-next');
    await closePaper();
    await resize([width,height]);
    await enter();
    const read = await save();
    assert.equal(registerRead(read),true);
    assert.equal(read.hoursLeft,stationVisit.hoursLeft);
    await station('rack');
    assert.equal(await page.locator('.seal-clue').count(),2);
    await select(wrong[0]);
    const tag = '.seal-parcel[data-parcel="'+right+'"]';
    await click(tag);
    assert.equal(await page.locator('.seal-numbers button[aria-pressed=true]').textContent(),String(parcels[right].number));
    await readClue('register');
    await readClue('receipt');
    await views('rack');
    assert.deepEqual(await save(),read);
    assert.match(await text('.seal-forecast'),/15:00/);
    assert.ok((await text('.seal-break')).includes(String(parcels[right].number)));
    await gapUpClose(null);
    await watchLight();
    await click('.seal-break');
    await page.locator('.seal-unwrapped .seal-counter[data-ready=true]').waitFor();
    const light = await page.evaluate(()=>window.mostLight);
    assert.ok(light<.5, 'the station shows between the rack and the crossbow: '+light.toFixed(2)+' of its light');
    await page.waitForTimeout(660);
    await views('reveal');
    await back();
    await gapInRoom(right,/^(Trois scellés|Three seals)$/);
    await shot('gap');
    const took = await save();
    assert.equal(took.hoursLeft,read.hoursLeft-.5);
    assert.equal(took.flags[visitKeyFor(took,'police')],1);
    assert.equal(hasCrossbow(took),true);
    assert.equal(boltsLeft(took),3);
    await enter();
    await gapInRoom(right,/^(Trois scellés|Three seals)$/);
    await station('rack');
    await gapUpClose(right);
    await select(right);
    assert.equal(await page.locator('.seal-break').isVisible(),false);
    assert.match(await text('.seal-status'),/arbalète était ici|crossbow was here/);
    assert.equal(await page.locator('.seal-numbers .broken').count(),1);
    assert.equal(await page.locator('.seal-open:not([hidden])').count(),0);
    await shot('gap-close');
    await select(wrong[0]);
    assert.match(await text('.seal-forecast'),/Dernière fouille|Last search/i);
    assert.equal(await page.locator('.seal-forecast .late').count(),1);
    await back();
    console.log(lang,'case, receipt, register, selection, zoom, reload and unwrapping OK');

    // A warning on the first visit, a locked rack on the next, free recovery on the last day.
    let previous = read;
    for (let attempt=0;attempt<2;attempt++) {
      const current = visit('police',4+attempt,{base:previous});
      await enter(current);
      await station('rack');
      await select(wrong[attempt]);
      if (attempt) assert.match(await text('.seal-status'),/cellule|cell/);
      await click('.seal-break');
      await page.waitForTimeout(900);
      await views('wrong'+attempt);
      await back();
      await page.locator('.chief-station[open]').waitFor();
      await page.keyboard.press('Escape');
      previous = await save();
      // A decoy stays on the rack once it is opened.
      if (!attempt) await gapInRoom(null,/^(Trois scellés|Three seals)$/);
      assert.equal(wrongSeals(previous),attempt+1);
      assert.equal(previous.hoursLeft,current.hoursLeft-.5);
      assert.ok(parcelBroken(previous,wrong[attempt]));
    }
    assert.equal(rackPlace(previous),'locked');
    assert.equal(await page.locator('[data-seal=rack]').getAttribute('aria-disabled'),'true');
    const unlocked = visit('police',7,{base:previous});
    await enter(unlocked);
    await station('rack');
    await select(wrong[1]);
    assert.equal(await page.locator('.seal-break').isVisible(),false);
    await select(wrong[2]);
    assert.match(await text('.seal-forecast'),/Gratuit|Free/);
    await click('.seal-break');
    await select(right);
    await shot('cell');
    await click('.seal-break');
    await page.locator('.seal-unwrapped').waitFor();
    await back();
    assert.equal(hasCrossbow(await save()),true);
    assert.equal((await save()).hoursLeft,unlocked.hoursLeft);

    await enter(visit('police',3,{hoursLeft:2.25}));
    await station('rack');
    assert.equal(await page.locator('.seal-clue').count(),0);
    await select(right);
    assert.equal(await page.locator('.seal-break').isVisible(),false);
    assert.equal(hasCrossbow(await save()),false);
    await back();
    console.log(lang,'both warnings, locked cell, unattended rack and daylight limit OK');

    // The opposite route is legal. The case no longer claims the crossbow is missing.
    await enter(visit('police',3));
    await station('register');
    await closePaper();
    await station('rack');
    assert.equal(await page.locator('.seal-clue[data-source=receipt]').count(),0);
    await select(right);
    await click('.seal-break');
    await page.locator('.seal-unwrapped').waitFor();
    await back();
    const empty = await save();
    assert.ok(hasCrossbow(empty));
    assert.equal(boltsLeft(empty),0);
    await enter(visit('garage',4,{base:empty,hoursLeft:4.5}));
    await openCase();
    assert.match(await text('.crossbow-kicker'),/pour l’arbalète|for the crossbow/i);
    assert.equal(boltsLeft(await save()),3);
    await shot('bow-first');
    await back();
    await page.close();
  }
  if (errors.length) throw Error(JSON.stringify(errors));
} finally {
  await browser.close();
  await server?.close();
}
