// node --import tsx tools/road-choices-check.mjs <preview URL> [screenshots] [demo]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';
import { newCampaign } from '../src/core/game.ts';
import { build } from '../src/core/yard.ts';
import { launch } from './browser.mjs';
import { endsInFullLines } from './last-lines.mjs';

const [url = 'http://127.0.0.1:5173/', dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const browser = await launch();
const key = 'putrid-swarm.save.v1';

async function tour(lang, width, height, day, detour=false) {
  const page = await browser.newPage({locale:lang, viewport:{width,height}, reducedMotion:lang==='fr'?'reduce':'no-preference'});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(15000);
  const click = selector => page.locator(selector).click();
  const press = button => page.keyboard.press(button);
  const wait = selector => page.locator(selector).waitFor({timeout:30000});
  const read = () => page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const shot = async name => {
    if (dir) {
      await page.waitForTimeout(600);
      await page.screenshot({path:dir+'/'+lang+day+(detour?'-detour':'')+'-'+name+'.png'});
    }
  };
  const picture = async () => {
    await page.waitForFunction(()=>document.querySelector('#ui').style.opacity==='1');
    // Compare the rendered road at display resolution, clear of the dialogue.
    const image = await page.screenshot({clip:{x:0,y:0,width:Math.floor(width*.6),height}});
    return sharp(image).removeAlpha().raw().toBuffer();
  };
  const again = async selector => {
    const before = await read();
    await page.reload();
    await wait('[data-menu-item=continue]');
    assert.match(await page.locator('.crt-note').innerText(),/route|road/i);
    await click('[data-menu-item=continue]');
    await wait(selector);
    const after = await read();
    for (const field of ['hoursLeft','rng','people','locations','yard','outbound','checkpoints'])
      assert.deepEqual(after[field],before[field],field+' changed on reload');
  };
  try {
    const {value:yard} = build(newCampaign(11),'log',17,11);
    const run = {...yard, day, hoursLeft:3};
    await page.addInitScript(({key,run,lang})=>{
      localStorage.setItem('putrid-swarm.warned','1');
      localStorage.setItem('putrid-swarm.lang',lang);
      localStorage.setItem('putrid-swarm.sound','off');
      if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(run));
    },{key,run,lang});
    await page.goto(url);
    await click('[data-menu-item=continue]');
    await click('.take-car');
    await click('[data-pin=garage]');
    await click('[data-adjust="-1"]');
    const garage = await page.locator('.map-searches').innerText();
    if (detour) {
      for (let i=0;i<3;i++) await click('[data-adjust="-1"]');
      assert.equal(await page.locator('.return-time dd').innerText(),'17:00');
      await click('.map-actions .btn-primary');
      await click('.travel-skip');
      await click('.road-choices button:first-child');
      const route = '.road-choices [data-destination=grocery]';
      assert.match(await page.locator(route).innerText(),/17:30.*\n.*17:00.*\n.*sabots/i);
      await click(route);
      await wait('.crossing-late');
      await again('.crossing-late');
      assert.match(await page.locator('.crossing-late').innerText(),/17:00.*18:00.*\+1 h/);
      await shot('late');
      await press('ArrowLeft');
      await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).where==='garage',key);
      const arrived = await read();
      assert.equal(arrived.outing.yardMinutes,120);
      assert.equal(arrived.locations.grocery.visits,0);
      assert.equal(arrived.locations.garage.visits,1);
      assert.ok(!arrived.outbound && !arrived.flags['herd:watched']);
      await page.reload();
      await click('[data-menu-item=rewind]');
      await click('.rewind-list button[data-moment=outing]');
      await click('.rewind-sheet .btn-primary');
      await wait('.take-car');
      const rewound = await read();
      assert.equal(rewound.where,'home');
      assert.deepEqual(rewound.yard,run.yard);
      assert.deepEqual(rewound.locations,run.locations);
      assert.ok(!rewound.outbound && !rewound.flags['road:mail'] && !rewound.flags['road:crossing']);
      assert.deepEqual(errors,[]);
      console.log(lang,width,'redirect, late warning, zero searches, farm track and rewind OK');
      return;
    }
    await click('[data-pin=hardware]');
    await click('[data-adjust="-1"]');
    await click('[data-adjust="-1"]');
    const hardware = await page.locator('.map-searches').innerText();
    assert.equal(await page.locator('.return-time dd').innerText(),'18:00');
    await click('.map-actions .btn-primary');
    if (day===2) await click('.travel-skip');
    await wait('.road-choices');
    await shot('stop');
    const before = await picture();
    await again('.road-choices');
    await shot('resumed');
    const after = await picture();
    const error = before.reduce((n,value,i)=>n+Math.abs(value-after[i]),0)/before.length;
    console.log(lang,'mean change per RGB channel',error.toFixed(3));
    assert.ok(error < 1,'parked road changed by '+error);
    const stop = await read();
    assert.equal(stop.yard.devices.at(-1).broken,true);
    assert.deepEqual(stop.checkpoints.map(c=>c.moment),['morning','outing']);
    assert.equal(stop.checkpoints.at(-1).state.yard.devices.at(-1).broken,false);
    assert.ok(!stop.checkpoints.at(-1).state.outbound);
    if (day===2) {
      await press('ArrowDown');
      assert.ok(await page.locator('.road-choices button:nth-child(2):focus').count());
      await press('Enter');
    } else await click('.road-choices button:first-child');
    const fork = '.road-choices [data-destination=hardware]';
    await wait(fork);
    const words = await page.locator('.road-talk').innerText();
    await again(fork);
    assert.equal(await page.locator('.road-talk').innerText(),words);
    await endsInFullLines(page,'.road-talk :is(p,blockquote)');
    await shot('tip');
    if (day===4) {
      assert.equal((await read()).people.camper.met,1);
      await click('[data-destination=garage]');
      await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).where==='garage',key);
      const trip = await read();
      assert.equal(trip.people.camper.met,1);
      assert.equal(trip.outing.yardMinutes,60);
      assert.ok(!trip.outbound && trip.outing.shutter);
    } else {
      await click(fork);
      const waitRoad = '.crossing-route[data-route=wait]';
      await wait(waitRoad);
      await again(waitRoad);
      assert.match(await page.locator(waitRoad).innerText(),/18:00/);
      await shot('herd');
      await press('Escape');
      await wait('[data-pin=hardware].sel');
      assert.equal(await page.locator('.map-searches').innerText(),hardware);
      const back = await read();
      assert.ok(!back.outbound && !back.flags['road:crossing'] && back.flags['road:mail']);
      assert.deepEqual(back.yard,stop.yard);
      assert.equal(back.hoursLeft,3);
      await click('[data-pin=garage]');
      assert.equal(await page.locator('.map-searches').innerText(),garage);
      await click('[data-pin=hardware]');
      await click('.map-actions .btn-primary');
      await click('.travel-skip');
      await wait(waitRoad);
      await again(waitRoad);
      await press('ArrowUp');
      await wait('.return-aim.due');
      const trip = await read();
      assert.equal(trip.outing.yardMinutes,60);
      assert.equal(trip.locations.hardware.visits,1);
      assert.ok(!trip.outbound && trip.flags['herd:watched']);
      assert.deepEqual(trip.yard,stop.yard);
    }
    assert.deepEqual(errors,[]);
    console.log(lang,width,day,'roadside, reload, target and damage OK');
  } finally { await page.close(); }
}

try {
  await tour('fr',1280,720,2);
  await tour('fr',1024,768,2,true);
  if (process.argv[4]!=='demo') await tour('en',1920,1080,4);
} finally { await browser.close(); }
