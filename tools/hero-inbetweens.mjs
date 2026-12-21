// Extra whole paintings for the close-up walk. The travel clock is still in
// sixteenths of a stride. A key at 8 is the opposite heel strike, 16 wraps.
import sharp from 'sharp';
import {readFile, writeFile} from 'node:fs/promises';

const layout=JSON.parse(await readFile('src/render/hero-walk.json'));
const {cellWidth:w,cellHeight:h}=layout;
const columns=layout.columns;
// Numbers keep the old cel. New drawings specify their exposure, source
// column, crown centre, crown height and lowest boot in the old coordinates.
const down=[
  0,[.66,'heel',0,136,23,327],1.33,2,3,4,
  [4.65,'front',0,139,18,318],
  [5.32,'front',1,140,17,314],
  6,[6.68,'swing',0,141,19,318],7.35,
  8,[8.66,'heel',1,142,24,327],9.33,10,11,12,
  [12.8,'front',2,140,17,319],
  [13.6,'lift',1,139,16,314],
  [14.4,'front',3,138,18,319],
  [15.2,'swing',1,137,20,325],
];
const right=[
  0,[.66,'right',0,167,25,326],[1.33,'right',1,165,27,322],
  2,[2.66,'heel',2,164,26,320],3.33,4,[5,'push',0,161,20,320],
  6,[6.66,'push',1,161,18,321],7.33,
  8,9,[9.66,'push',2,166,21,315],10.33,[11,'push',3,165,18,319],
  12,[12.66,'heel',3,164,13,320],[13.33,'swing',2,163,13,317],[14,'swing',3,163,14,316],
  [15,'right',3,166,19,324],
];
// The pivot drawings are centred on the odd beats between the eight keys.
// Register them in the same 288 x 352 coordinates as the front walk.
const inside_right=[[5,'bend',0,150,15,322],[13,'bend',1,151,15,322]];
const profile_right=[[3,'bend',2,159,19,322],[5,'bend',3,157,15,322]];

// Match the jacket and shadow values of the original walk and pivot sheets.
const light={front:.9,right:.95,push:.95,bend:.93};

function measure({data,info:{width,height}}) {
  let top=height, bottom=-1;
  for(let i=3;i<data.length;i+=4) if(data[i]>127) {
    const y=Math.floor(i/(4*width));
    top=Math.min(y,top);
    bottom=Math.max(y,bottom);
  }
  function centre(y1,y2) {
    let sum=0,count=0;
    for(let y=y1;y<=y2;y++) for(let x=0;x<width;x++) if(data[(y*width+x)*4+3]>127) {
      sum+=x;
      count++;
    }
    if(!count)throw Error('Missing crown or sole');
    return Math.round(sum/count);
  }
  const hair=centre(top+Math.round(.025*(bottom-top)),top+Math.round(.083*(bottom-top)));
  return [hair,top,centre(bottom-5,bottom),bottom];
}

const tiles=[];
const slots=[];
async function track(sequence) {
  const exposures=[];
  for(const entry of sequence) {
    if(typeof entry==='number') {
      exposures.push({at:entry,cel:Math.floor(entry)});
      continue;
    }
    const [at,name,col,x,y,sole]=entry;
    const slot=slots.length,marks=[];
    exposures.push({at,slot});
    slots.push(marks);
    const sheet=sharp('art/raw/hugo_between_'+name+'.png');
    const {width,height}=await sheet.metadata();
    const cw=Math.floor(width/4),ch=Math.floor(height/2);
    for(const arm of [0,1]) {
      const source=await sheet.clone().extract({left:cw*col,top:ch*arm,width:cw,height:ch})
        .ensureAlpha().raw().toBuffer({resolveWithObject:true});
      const {data,info}=source;
      for(let i=3;i<data.length;i+=4)data[i]=Math.max(0,Math.min(255,Math.round((data[i]-38)*1.28)));
      const [,top,,bottom]=measure(source);
      // One scale for the entire drawing, including boots and loose sleeves.
      const brightness=name==='swing' && col>=2 ? .95 : light[name]??1;
      const tile=await sharp(data,{raw:info}).resize(Math.round(cw*(sole-y)/(bottom-top)))
        .modulate({brightness})
        .raw().toBuffer({resolveWithObject:true});
      const [hair,crown,boot,ground]=measure(tile);
      const dx=x-hair,dy=y-crown;
      const pixels=Buffer.alloc(w*h*4);
      for(let i=0;i<tile.data.length;i+=4) {
        if(!tile.data[i+3])continue;
        const u=(i/4)%tile.info.width+dx,v=Math.floor(i/4/tile.info.width)+dy;
        if(u<0 || u>=w || v<0 || v>=h)throw Error('Clipped '+name+' '+col);
        tile.data.copy(pixels,(u+v*w)*4,i,i+4);
      }
      marks.push([x,y,boot+dx,ground+dy]);
      tiles.push({input:pixels,raw:{width:w,height:h,channels:4},
        left:(slot%columns)*w,top:(2*Math.floor(slot/columns)+arm)*h});
    }
  }
  return exposures;
}
const tracks={down:await track(down),right:await track(right),
  inside_right:await track(inside_right),profile_right:await track(profile_right)};
const create={width:columns*w,height:2*Math.ceil(slots.length/columns)*h,channels:4,background:'#0000'};
await sharp({create}).composite(tiles).webp({quality:96,alphaQuality:100})
  .toFile('public/assets/sprites/hero_between.webp');
await writeFile('src/render/hero-between.json',JSON.stringify({columns,...tracks,slots})+'\n');
console.log('hero_between',create.width,create.height,tiles.length,'paintings');
