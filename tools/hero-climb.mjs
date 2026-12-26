// Three views of the same climb. Each row pair uses one scale throughout,
// measured on the first standing pose. A tucked leg never changes body size.
import sharp from 'sharp';
import {readFile,writeFile} from 'node:fs/promises';

const w=288,h=300,columns=8;
// The far boot stays down after the swing. Pass through the same bent
// knees on the way into and out of the landing crouch.
const order=[0,1,2,12,3,4,13,5,6,14,8,15,10,9,10,11];
const views=['','_one_arm','_near'];
const halts=['right','right_one_arm','left_one_arm'];
const walk=JSON.parse(await readFile('src/render/hero-walk.json','utf8'));
const tiles=[],crowns=[],heights=[];
const load=path=>sharp('art/raw/'+path+'.png').ensureAlpha().raw().toBuffer({resolveWithObject:true});
const extra=await load('hugo_climb_push');
for(const [row,suffix] of views.entries()) {
  const body=await load('hugo_climb'+suffix);
  const marks=[];
  for(const [cel,id] of order.entries()){
    const mid=id>=12;
    const {data,info}=mid?extra:body;
    if(info.width!==1448 || info.height!==1086)throw Error('Check climb registration '+suffix);
    const i=mid?row*4+id-12:id;
    const x0=i%4*362, y0=Math.floor(i/4)*362;
    // The first heel extends into the gutter below the top row.
    const gutter=mid?362:370;
    const start=i<4?0:i<8?gutter:724, end=i<4?gutter:i<8?724:1086;
    let pixels=Buffer.alloc(362*376*4);
    const threshold=mid?100:46;
    let top=376,bottom=0;
    for(let y=start;y<end;y++)for(let x=0;x<362;x++){
      const source=4*(y*info.width+x0+x);
      const a=data[source+3];
      if(a<=threshold)continue;
      const pos=4*((y-y0+3)*362+x);
      data.copy(pixels,pos,source,source+3);
      pixels[pos+3]=Math.min(255,Math.round((a-threshold)*255/(235-threshold)));
      if(a>140){top=Math.min(top,y-y0+3);bottom=Math.max(bottom,y-y0+3)}
    }
    if(!cel)heights.push(bottom-top);
    // At rest use the same painted passing poses as the walk. The two
    // long-stride extremes of the source sheet read as kicks at zero speed.
    const join=cel===0 || cel===15;
    if(join) {
      const {cellWidth,cellHeight}=walk;
      const halt=sharp('art/cels/hero/halt_'+halts[row]+'.png')
        .extract({left:(cel===0?5:6)*cellWidth*2,top:0,width:cellWidth*2,height:cellHeight*2});
      const height=Math.round(cellHeight*heights[row]/(row===2?walk.left:walk.right).height);
      const width=Math.round(height*cellWidth/cellHeight);
      pixels=await halt.resize(width,height).flop(row===2)
        .extend({left:Math.floor((362-width)/2),right:Math.ceil((362-width)/2),top:0,bottom:0,background:'#0000'})
        .ensureAlpha().raw().toBuffer();
      // Register from the crown, keeping both soles clear of the cell edge.
      const first=pixels.findIndex((a,i)=>i%4===3 && a>140);
      const offset=Math.floor(first/(362*4))-8;
      pixels=pixels.subarray(offset*362*4,(offset+376)*362*4);
      top=8;
      bottom=Math.floor(pixels.findLastIndex((a,i)=>i%4===3 && a>140)/(362*4));
    }
    let sum=0,count=0;
    for(let y=top+7;y<top+26;y++)for(let x=0;x<362;x++) {
      if(pixels[(y*362+x)*4+3]>125){sum+=x;count++}
    }
    if(!count || bottom-top<210)throw Error('Incomplete figure '+suffix+' '+i);
    marks.push([Math.round(sum/count),top,bottom]);
    // The four inserts on the two-arm sheet were painted in brighter light.
    const brightness=join ? 1 : row ? .96 : mid ? .86 : .99;
    const input=await sharp(pixels,{raw:{width:362,height:376,channels:4}})
      .resize(w).modulate({brightness}).png().toBuffer();
    tiles.push({input,top:(row*2+Math.floor(cel/columns))*h,left:cel%columns*w});
  }
  crowns.push(marks);
}
const atlas=await sharp({create:{width:w*columns,height:6*h,channels:4,background:'#0000'}})
  .composite(tiles).webp({quality:95,alphaQuality:100,smartSubsample:true}).toFile('public/assets/sprites/hero_climb.webp');
await writeFile('src/render/hero-climb.json',JSON.stringify({w,h,columns,sourceWidth:362,heights,crowns})+'\n');
console.log('hero_climb',atlas.width,atlas.height,atlas.size);
