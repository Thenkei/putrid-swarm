// node tools/bake-wagon.mjs [--proof] [--stills]
// Crop at the recorded landmarks. None of the perspective or glazing is
// reconstructed at run time. The only moving layers are wheels and body.
import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bakeBoarding } from './wagon-boarding.mjs';
import { bakeRear } from './wagon-rear.mjs';
import { oneArmCel } from './wagon-sleeve.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = join(root, 'node_modules/wagon-look/2d');
const proof = process.argv.includes('--proof');
const output = proof ? dir : join(root, 'public/assets/sprites');
const file = name => join(dir, name + '.png');
const raw = name => join(root, 'art/raw/wagon_2d_' + name + '.png');
const descriptors = join(root, 'src/render/wagon-turn.json');
const manifestPath = join(root, 'public/assets/manifest.json');
const manifest = JSON.parse(await readFile(manifestPath));
const cels = JSON.parse(await readFile(join(root, 'tools/wagon-cels.json')));
const rig = JSON.parse(await readFile(descriptors));
const { columns, resolution, cabin } = rig;
const W = rig.width * resolution, H = rig.height * resolution;
const transparent = '#00000000';
const blank = (width, height) => sharp({create: {width, height, channels: 4, background: transparent}});
await mkdir(dir, {recursive:true});

// The transparent sheets have faint residual paint in the gaps. Preserve
// only the two-pixel antialias fringe around solid ink. The two parking
// views overlap in X, so separate them at the diagonal gap first.
async function cut(sheet, [left, top, width, height], side) {
  const data = await sharp(raw(sheet)).extract({left, top, width, height}).ensureAlpha().raw().toBuffer();
  const solid = new Uint8Array(width * height);
  for (let i=0; i<solid.length; i++) {
    const x=left+i%width, y=top+Math.floor(i/width);
    if (side && (x < 906 - (y-480)*.22) !== (side === 'front')) data[4*i+3]=0;
    solid[i]=Number(data[4*i+3]>=100);
  }
  for (let i=0; i<solid.length; i++) {
    if (solid[i]) continue;
    let edge=false;
    for (let y=-2; y<=2 && !edge; y++) for (let x=-2; x<=2; x++)
      if (solid[i+y*width+x]) { edge=true; break; }
    if (!edge || data[i*4+3]<=5) data[4*i+3]=0;
  }
  return sharp(data,{raw:{width,height,channels:4}}).png().toBuffer();
}
async function sprite(key,image) {
  const filename=key+'.webp';
  const info=await image.webp({quality:95,smartSubsample:true,effort:5}).toFile(join(output,filename));
  manifest[key]={file:'sprites/'+filename,w:info.width,h:info.height};
  console.log(key,info.width,info.height,info.size);
}
async function atlas(key, cells, width, height) {
  const layers = cells.map((input,i)=>({input,left:i%columns*width,top:Math.floor(i/columns)*height}));
  await sprite(key,blank(columns*width,Math.ceil(cells.length/columns)*height).composite(layers));
}

const images = new Map();
for (const {tag,crop} of cels) {
  if (process.argv.includes('--stills') && tag!=='c00') continue;
  const png = await cut('turn_'+tag[1],crop);
  images.set(tag,png);
  if (proof) await writeFile(file(tag),png);
}
const first=images.get('c00');
await writeFile(file('seated-source'),first);
await writeFile(file('empty-source'),await cut('parking',[13,79,895,748],'front'));
await writeFile(file('rear-source'),await cut('parking',[893,96,869,700],'rear'));
for (const suffix of ['', '_one_arm']) {
  const png=suffix ? await oneArmCel('c00',first) : first;
  await sharp(png).resize(464).extend({left:8,right:8,top:1,bottom:7,background:transparent})
    .png().toFile(file('seated'+suffix));
}
await bakeBoarding(dir,output);
await bakeRear(dir);
for (const [source,key] of [['parked','front'],['rear','back'],['return','return'],['ferry','ferry']])
  await sprite('wagon_'+key,sharp(file(source)));

const registered = (input,[left,top,width]) => sharp(input).resize(width).png().toBuffer()
  .then(input=>blank(W,H).composite([{input,left,top}]).png().toBuffer());
const mask = (path,width,height) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><path fill="white" d="${path}"/></svg>`);

// Separate the rubber along the lip of the painted wheel arches. A narrow
// dark underlap closes the arch as the suspension rocks on the fixed wheels.
async function layers(png,cel,path) {
  const {crop:[,,width,height],place}=cel;
  if (!path) throw new Error('Missing wheel arches for '+cel.tag);
  const alpha=await sharp(mask(path,width,height)).extractChannel('alpha').raw().toBuffer();
  const chassis=await sharp(png).raw().toBuffer(), wheels=Buffer.from(chassis);
  for(let i=0;i<alpha.length;i++){
    const a=alpha[i]/255;
    chassis[4*i+3]=Math.round(chassis[4*i+3]*(1-a));
    wheels[4*i+3]=Math.round(wheels[4*i+3]*a);
  }
  const image = data => sharp(data,{raw:{width,height,channels:4}}).png().toBuffer();
  const body=await registered(await image(chassis),place);
  const tyre=await registered(await image(wheels),place);
  const [ink,rubber]=await Promise.all([body,tyre].map(pic=>sharp(pic).raw().toBuffer()));
  for (let i=W; i<W*H; i++) {
    // At a top edge of rubber, extend the wheel well *under* opaque
    // bodywork. Stop before any exposed alpha at the silhouette.
    if (rubber[4*i+3]<128 || rubber[4*(i-W)+3]>=128) continue;
    for (let n=1; n<=6; n++) {
      const p=4*(i-n*W);
      if (ink[p+3]<60) break;
      rubber.writeUInt32LE(0xff17212c,p);
    }
  }
  const under=await sharp(rubber,{raw:{width:W,height:H,channels:4}})
    .extract({left:0,top:rig.tyreTop*resolution,width:W,height:H-rig.tyreTop*resolution}).png().toBuffer();
  return {body,under};
}
async function patch(png,cel) {
  const hand=await oneArmCel(cel.tag,png);
  const [a,b]=await Promise.all([png,hand].map(p=>sharp(p).raw().toBuffer()));
  const [,,width,height]=cel.crop;
  for(let i=0;i<a.length;i+=4) if(a.readUInt32LE(i)===b.readUInt32LE(i)) b[i+3]=0;
  const overlay=await sharp(b,{raw:{width,height,channels:4}}).png().toBuffer();
  return sharp(await registered(overlay,cel.place)).extract({
    left:cabin.x*resolution,top:cabin.y*resolution,width:cabin.w*resolution,height:cabin.h*resolution
  }).png().toBuffer();
}
function hubs(cel) {
  const [x,y,w]=cel.place, k=w/cel.crop[2];
  return cel.hubs.map(([u,v,rx,ry,m])=>[(x+u*k)/resolution,(y+v*k)/resolution,rx*k/resolution,ry*k/resolution,m]
    .map(n=>Number(n.toFixed(3))));
}
if(!process.argv.includes('--stills')){
  const { arches }=await import('./wagon-arches.mjs');
  const bodies=[],wheels=[],sleeves=[];
  rig.angles=cels.map(c=>c.angle);
  rig.hubs=cels.map(hubs);
  for(const cel of cels){
    const png=images.get(cel.tag);
    const {body,under}=await layers(png,cel,arches[cel.tag]);
    bodies.push(body);
    wheels.push(under);
    sleeves.push(await patch(png,cel));
  }
  // The driver changes lock while stopped. Swap just the front tyre, leaving
  // the roof, hands and glass of the 20° drawing absolutely stationary.
  const base=cels.find(c=>c.tag==='c02'), turning=cels.find(c=>c.tag==='c23');
  const [,,width,height]=base.crop;
  const cutout=await sharp(images.get('c23')).extract({left:11,top:12,width,height}).composite([{
    input:mask('M117 405V384 C135 366 140 324 157 332 C175 337 183 376 185 403 L193 425 205 435 221 438 230 488H117Z',width,height),
    blend:'dest-in'
  }]).png().toBuffer();
  const lock=await sharp(images.get('c02')).composite([{input:cutout}]).png().toBuffer();
  wheels.push((await layers(lock,base,arches.c02)).under);
  const [cx,cy,...axes]=turning.hubs[1];
  rig.hubs.push(hubs({...base,hubs:[base.hubs[0],[cx-11,cy-12,...axes]]}));
  await atlas('car_turn_sweep',bodies,W,H);
  await atlas('wagon_tyres',wheels,W,H-rig.tyreTop*resolution);
  await atlas('wagon_cabin_one_arm',sleeves,cabin.w*resolution,cabin.h*resolution);
  const {hubs:centres,...settings}=rig;
  const metadata=JSON.stringify(settings,null,2).slice(0,-2)+',\n  "hubs": [\n'+centres.map(v=>'    '+JSON.stringify(v)).join(',\n')+'\n  ]\n}\n';
  await writeFile(proof?join(dir,'wagon-turn.json'):descriptors,metadata);
  delete manifest.car_tyre;
  delete manifest.car_wheel_faces;
}
if(!proof)await writeFile(manifestPath,JSON.stringify(manifest,null,2)+'\n');
