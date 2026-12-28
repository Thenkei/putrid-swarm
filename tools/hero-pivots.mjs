// Bake the other camera angles and the passing poses for Hugo's turns.
// Run after the original walk and halt sheets. No inference at runtime.
import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';

const sprites='public/assets/sprites/';
const layout='src/render/hero-walk.json';
const walk=JSON.parse(await readFile(layout));
const W=224, H=288, baseline=264, height=246;
const materials=new Map();
async function load(file) {
  if (!materials.has(file)) {
    const {data,info:{width,height}}=await sharp(file).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    materials.set(file,{data,width,height});
  }
  return materials.get(file);
}

function bounds({data,width,height}, row, column, columns, rows, flip=false) {
  const cw=Math.floor(width/columns), ch=Math.floor(height/rows);
  const left=Math.round(column*width/columns), top=Math.round(row*height/rows);
  const image=Buffer.alloc(cw*ch*4);
  let min=ch,max=0;
  for(let y=0;y<ch;y++) for(let x=0;x<cw;x++) {
    const i=4*((top+y)*width+left+(flip?cw-1-x:x)), a=data[i+3];
    if(a<38) continue;
    const dest=4*(y*cw+x);
    data.copy(image,dest,i,i+3);
    image[dest+3]=Math.min(255,Math.round((a-38)*1.28));
    if(a>127){min=Math.min(min,y);max=Math.max(max,y)}
  }
  // The head and the supporting leg are centred independently of loose hands.
  const centre=(from,to)=>{
    const xx=[];
    for(let y=Math.round(min+(max-min)*from);y<=Math.round(min+(max-min)*to);y++){
      for(let x=0;x<cw;x++)if(image[(y*cw+x)*4+3]>127)xx.push(x);
    }
    return xx.length ? Math.round(xx.reduce((a,b)=>a+b)/xx.length) : cw/2;
  };
  return {image,raw:{width:cw,height:ch,channels:4},min,max,hip:centre(.51,.6),crown:centre(.025,.083)};
}

const sheets=['profile','profile_short','profile_near','away','away_short','interior','interior_short','interior_near','standing'];
const keys={};
for(const name of sheets){
  const source=await load('art/raw/hugo_'+name+'.png');
  keys[name]=Array.from({length:8},(_,i)=>bounds(source,i>>2,i%4,4,2));
  if(process.argv.includes('--measure'))console.log(name,keys[name].map(k=>[k.hip,k.crown,k.min,k.max].join('/')).join(' '));
}

// Centre the pelvis, not the full silhouette. The forehead leads by a little
// more in profile. The two rows of the rear drawing have the same lead boot,
// so it supplies one set of four leg keys, reflected for the other support.
const angles=['profile_right','profile_left','away','inside_right','inside_left'];
const poseKeys={
  profile_right:['profile','profile_short'],profile_left:['profile','profile_near'],
  away:['away','away_short'],inside_right:['interior','interior_short'],inside_left:['interior','interior_near']
};
const columns=9;
const tiles=[];
function place(tile,row,col){
  tiles.push({input:tile,raw:{width:W,height:H,channels:4},left:col*W,top:row*H});
}
const motion=[0,3,-1,-3,0,3,-1,-3];
async function part(name,id,mirror,dx,dy){
  const k=keys[name][id];
  const scale=(height-motion[id])/(k.max-k.min);
  const sx=Math.round(W/2+(mirror?-dx:dx));
  const size=Math.round(k.raw.width*scale);
  const left=sx-Math.round((mirror?k.raw.width-k.crown:k.crown)*scale);
  const top=Math.round(baseline-height+motion[id]-k.min*scale+dy);
  const input=sharp(k.image,{raw:k.raw});
  if(mirror)input.flop();
  const {data,info}=await input.resize(size).modulate({saturation:1.04,brightness:.95}).raw().toBuffer({resolveWithObject:true});
  const out=Buffer.alloc(W*H*4);
  for(let y=0;y<info.height;y++) {
    if(y+top<0||y+top>=H)continue;
    const start=(y*size+Math.max(0,-left))*4, end=(y*size+Math.min(size,W-left))*4;
    data.copy(out,((y+top)*W+Math.max(0,left))*4,start,end);
  }
  return out;
}

for(const [index,way] of angles.entries()){
  const side=way.startsWith('profile'),rear=way==='away',flip=way.endsWith('left');
  for(const injured of [0,1]){
    const row=index*2+injured;
    const name=poseKeys[way][injured];
    for(let i=0;i<8;i++){
      const n=(i+(flip ? 4 : 0))%8;
      const mirrored=rear ? i>=4 : flip;
      const dx=rear ? [2,3,2,0][i%4] : side ? [17,19,17,14,17,19,17,14][n] : [10,10,9,10,11,12,11,10][n];
      // The same foot is forward in the first key of both rear rows.
      const k=rear ? (i%4+[0,4,0,4][i%4]) : n;
      const bottom=await part(name,k,mirrored,dx,0);
      if(rear && injured) {
        // The tied sleeve was painted at screen right. Face it left on both steps.
        const torso=await part(name,[1,2,3,2,1,0,4,5][i],true,mirrored?dx:-dx,0);
        torso.copy(bottom,0,0,4*W*164);
      }
      if(name==='interior_near' && (n===5 || n===7)) {
        // Two retouches left the old fist in front of the hip. Use the
        // neighbouring jacket with the same folded sleeve and intact hem.
        const torso=await part(name,6,mirrored,dx,0);
        torso.copy(bottom,0,0,4*W*153);
      }
      if(side && (n===6 || n===7)) {
        // On the return swing the forward arm has already passed the hip.
        const torso=await part(name,n===6?1:0,mirrored,dx,n===6?-4:-3);
        // The forward knee in key 7 crosses the cuff line.
        const knee=Buffer.from(bottom);
        torso.copy(bottom,0,0,4*W*157);
        for(let y=129;y<158;y++)for(let x=0;x<W;x++){
          const d=flip?W-x:x, at=4*(y*W+x);
          if(d>112+(157-y)*.7 && n===7 && knee[at+3]>100)knee.copy(bottom,at,at,at+4);
        }
      }
      place(bottom,row,i);
    }
    // Side and rear halts plant both boots. Use the resting figures for
    // the quiet breath, without freezing on a passing pose.
    const still=await part('standing',(index<3?index:3)+4*injured,false,[5,-5,0,0,0][index],0);
    place(still,row,columns-1);
  }
}
const atlas=await sharp({create:{width:W*columns,height:H*angles.length*2,channels:4,background:'#00000000'}}).composite(tiles).png().toBuffer();
await sharp(atlas).webp({quality:90,smartSubsample:true}).toFile(sprites+'hero_pivots.webp');
if(process.argv.includes('--proof'))await sharp(atlas).flatten({background:'#796853'}).resize(1200).toFile('node_modules/hugo-pivots.webp');

// In atlas pixels, measure the middle of the hair and the bottom of the
// boot carrying the weight. These stay valid on the smaller decoded images.
function landmarks(data,w,h,top=0,left=0,stride=w) {
  const opaque=(x,y)=>data[4*((top+y)*stride+left+x)+3]>145;
  let y=0;
  while(y<h && !Array.from({length:w},(_,x)=>opaque(x,y)).some(Boolean))y++;
  if(y===h)throw Error('Missing cel');
  const band=Math.round(h*.058);
  const mid=(row,r=0)=>{
    let n=0,s=0;
    for(let i=row-r;i<=row+r;i++)for(let x=0;x<w;x++){
      if(opaque(x,i)){n++;s+=x}
    }
    return Math.round(s/n);
  };
  const hair=mid(y+band,4);
  let bottom=h-1;
  while(bottom>0&&!Array.from({length:w},(_,x)=>opaque(x,bottom)).some(Boolean))bottom--;
  return [hair,y,mid(bottom-3,2),bottom];
}

const measures={};
for(const [key,file] of [['walk','hero_walk'],['halt','hero_halt']]){
  const {data,width}=await load(sprites+file+'.webp');
  const {cellWidth:w,cellHeight:h}=walk;
  measures[key]=Array.from({length:20},(_,r)=>Array.from({length:8},(_,c)=>landmarks(data,w,h,r*h,c*w,width)));
}
measures.pivot=Array.from({length:10},(_,row)=>Array.from({length:9},(_,col)=>{
  const tile=tiles.find(t=>t.top===row*H && t.left===col*W);
  return landmarks(tile.input,W,H);
}));
if(Object.values(measures).flat(3).some(k=>!Number.isFinite(k)))throw Error('Missing head or support');
await writeFile('src/render/hero-anchors.json',JSON.stringify(measures).replaceAll(']],[[',']],\n[[')+'\n');
// Keep the geometry of the original walk and its two extra quarter-turns
// in one place. The older five-view bake may have just replaced this file.
for (const [direction,step] of [['profile_right',[-145,0]],['profile_left',[145,0]],['away',[0,51]]]) {
  walk[direction]={footX:W/2,footY:baseline,height,step:step.map(v=>Math.round(v*height/304))};
}
await writeFile(layout,JSON.stringify(walk,null,2)+'\n');
