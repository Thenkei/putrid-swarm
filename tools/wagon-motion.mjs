// Driving poses share a small atlas of details cut from the artist's own
// paintings. The masks below are in original cutout pixels, before placement.
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

const parts = {
  // Head, right grip, wood inside the rack, and the two leather straps.
  c00: [
    'M372 201 377 198 Q386 202 379 219 L370 236 361 235Z',
    'M282 243 Q286 231 297 230 L304 240 295 247 287 245Z',
    'M217 86 378 14 491 58 336 145 220 107Z',
    'M234 80 255 72 375 117 388 145 377 152 363 126Z M328 31 345 23 466 72 476 101 463 107 452 84Z',
  ],
  c03: [
    'M353 175 Q347 163 361 157 L378 151 Q392 151 390 168 L386 190 Q375 201 363 191Z',
    'M370 224 376 213 386 207 399 213 391 229 372 233Z',
    'M115 73 240 16 402 79 401 100 284 148 276 133Z',
    'M127 106 137 80 277 22 296 29 152 90 145 115Z M222 147 232 117 362 59 383 66 248 129 242 154Z',
  ],
  c02: [
    'M293 181 Q291 166 306 164 L319 162 Q334 163 326 190 L322 204 311 210 297 200Z',
    'M286 234 Q289 222 302 219 L312 226 304 237 289 240Z',
    'M92 37 258 15 335 101 335 119 170 142 154 126Z',
    'M87 73 98 50 277 26 286 38 107 63 97 82Z M130 125 142 100 322 75 331 88 149 113 140 134Z',
  ],
};

// Hugo turns his head over his left shoulder. His face passes behind the
// front post, so cut the new profile to the two separate panes of glass.
const frontPane = 'M315 186 343 195 Q350 196 344 206 L331 239 314 228Z';
const sidePane = 'M371 201 392 191 406 225 395 237 378 239 367 243 357 236Z';
const faces = [
  ['c01', 'M239 185 Q234 165 257 165 Q281 165 273 194 L266 210 254 215 244 206Z', 236, 165, 41, 50],
  ['c03', 'M354 170 Q350 160 365 155 L377 151 Q393 151 389 170 L386 190 378 195 Q358 192 354 170Z', 352, 151, 39, 45],
  ['c51', 'M362 140 383 120 Q397 119 391 137 L393 146 391 147 391 158 386 159 Q364 157 361 140Z', 361, 119, 34, 41],
  ['c53', 'M374 112 377 95 395 96 Q406 100 404 115 L406 120 404 122 404 128 396 130 382 123Z', 374, 95, 33, 36],
];

const canvas = (width, height) => sharp({create: {width, height, channels: 4, background: '#0000'}});
const mask = (width, height, path) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><path d="${path}"/></svg>`);

async function portrait(images, index, width, left, top, flip = false) {
  const [tag, path, x, y, w, h] = faces[index];
  const art = sharp(images.get(tag));
  const size = await art.metadata();
  const cut = await art.composite([{input: mask(size.width, size.height, path), blend: 'dest-in'}]).png().toBuffer();
  const input = await sharp(cut).extract({left:x, top:y, width:w, height:h})
    .flop(flip).resize(width).modulate({brightness: index < 2 ? .82 : .95}).png().toBuffer();
  return {input, left, top};
}

async function glance(images, step) {
  const [width, left, top] = [[34,348,195], [35,355,194], [35,359,194], [34,360,195], [40,329,194], [40,336,194]][step];
  const face = await portrait(images, step >= 4 ? 1 : step, width, left, top, step >= 4);
  // The driver leans into the windscreen. Move his original ear and collar
  // towards the pillar, leaving a sliver of hair behind the post.
  if (step >= 4) {
    const nape = await sharp(images.get('c00')).extract({left:364, top:196, width:34, height:50}).png().toBuffer();
    return canvas(620, 475).composite([
      {input:nape, left:357, top:196},
      face,
      {input:mask(620, 475, frontPane + ' M371 201 381 199 383 219 376 227 376 234 364 240 357 236Z'), blend:'dest-in'},
    ]).png().toBuffer();
  }
  // Fill the small area behind his turning head from the adjacent headrest.
  const seat = await sharp(images.get('c00')).extract({left:386, top:198, width:24, height:28})
    .flop().resize(30).png().toBuffer();
  const cabin = await canvas(620, 475).composite([
    {input:seat, left:351, top:198},
    {input:Buffer.from(`<svg width="620" height="475" xmlns="http://www.w3.org/2000/svg">
      <path d="M354 215 375 217 382 227 378 233 371 238 361 240Z" fill="#573e2a"/>
      <path d="M353 234 Q369 227 376 232 L371 235 362 238Z" fill="#926838"/>
      <path d="M354 235 Q364 230 371 231 L363 234 359 237Z" fill="#c48b4b"/>
      <path d="M355 238 376 230 368 235 364 235 363 238Z" fill="#422e22"/>
    </svg>`), left:0, top:0},
    face,
    {input:mask(620, 475, sidePane), blend:'dest-in'},
  ]).png().toBuffer();
  return cabin;
}

export async function bakeMotion(images, sprite) {
  const cels = JSON.parse(await readFile(new URL('./wagon-cels.json', import.meta.url)));
  const layers = [];
  // 240 × 100 local units at the same 1.5× density as the driving sheet.
  async function add(row, col, tag, input, path) {
    const {crop:[,,width,height],place:[x,y,w]} = cels.find(c => c.tag === tag);
    const art = path ? await sharp(input).composite([{input:mask(width,height,path),blend:'dest-in'}]).png().toBuffer() : input;
    const paint = await sharp(art).resize(w).png().toBuffer();
    const sheet = await canvas(576,456).composite([{input:paint,left:x,top:y}]).png().toBuffer();
    const top = row < 3 && col >= 2 ? 36 : 150;
    const tile = await sharp(sheet).extract({left:108, top, width:360, height:150}).png().toBuffer();
    layers.push({input:tile,left:col*360,top:row*150});
  }
  for (const [row, tag] of ['c00','c03','c02'].entries()) {
    for (const [col, path] of parts[tag].entries()) await add(row, col, tag, images.get(tag), path);
  }
  for (let i=0; i<6; i++) await add(3 + Math.floor(i/4), i%4, 'c00', await glance(images,i));
  await sprite('wagon_motion', canvas(1440,750).composite(layers));
}
