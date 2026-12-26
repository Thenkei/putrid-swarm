// Called by bake-wagon.mjs once the door and seated views are available.
// Keep Hugo's painted action, including the knotted sleeve, over the same wagon
// that waits for him in the yard. All paths are in the original 600 x 444 cells.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { cabinPatch, makeDoors } from './wagon-door.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const cels = join(root, 'art/cels/hero');
const sprites = join(root, 'public/assets/sprites');
const { board, boardTurn } = JSON.parse(await readFile(join(root, 'src/render/hero-acts.json')));
const walk = JSON.parse(await readFile(join(root, 'src/render/hero-walk.json')));
const ink = JSON.parse(await readFile(join(root, 'src/render/wagon-board-ink.json')));
const { cellWidth: width, cellHeight: height, car: [left, top, k, w, h] } = board;
const blank = (width, height) => sharp({ create: { width, height, channels: 4, background: '#0000' } });

// Trace only the parts of each pose over the old bodywork. Let the original
// transparency keep the fine edges of the boots once they're clear of the car.
const pivot = [
  // The two poses between the barn approach and reaching for the handle.
  [
    'M352 151 Q365 128 380 144 L384 153 383 164 389 169 Q401 172 408 201 L416 239 413 244 400 251 398 279 434 403 325 403 357 279 362 186 367 178 359 176 352 169 353 161Z',
    'M352 151 Q365 129 380 145 L384 155 383 164 390 170 Q402 176 405 206 L412 243 399 253 397 279 433 402 325 402 357 280 362 201 365 178 359 176 352 169 353 161Z',
  ],
  [
    'M355 153 Q369 133 385 150 L386 157 384 170 395 171 405 181 Q424 193 420 252 L418 269 411 272 408 268 399 286 457 404 321 404 362 279 363 263 357 271 353 282 343 279 341 271 350 257 358 232 355 197 364 179 361 169Z',
    'M355 153 Q369 133 385 150 L386 157 384 170 395 171 405 181 Q424 193 420 252 L418 269 411 272 408 268 399 286 457 404 321 404 362 279 366 259 363 232 365 209 358 202 354 194 360 195 363 181 361 169Z',
  ],
];

const reach = [
  null, // The halt comes directly from the walk strip.
  [
    'M381 150 Q393 125 415 140 L410 151 412 159 415 161 411 166 410 170 403 173 411 181 411 204 409 223 412 249 418 270 415 277 405 280 402 276 399 266 410 400 335 400 366 280 364 258 360 254 364 227 365 197 368 181 374 167 385 164Z',
    'M373 148 Q387 125 408 141 L403 153 405 160 400 169 394 173 402 181 401 202 398 228 402 258 410 269 408 277 398 281 394 276 393 264 407 401 330 401 359 280 357 258 353 252 355 231 360 213 360 196 350 185 360 187 371 168 377 166Z',
  ],
  [
    'M358 148 Q376 130 391 149 L389 165 398 167 415 187 426 222 422 253 420 269 414 271 411 267 411 260 400 289 443 404 323 404 370 288 366 258 360 267 359 279 350 275 348 269 353 259 357 239 355 198 365 180 361 163Z',
    'M359 148 Q376 130 392 149 L390 165 400 168 418 189 427 218 427 245 421 255 418 269 413 270 411 266 410 260 400 289 443 404 324 404 370 288 367 260 364 254 366 222 362 204 353 199 356 194 361 193 363 180 361 163Z',
  ],
  [
    'M346 148 Q359 132 378 146 L379 153 375 166 386 169 398 187 409 215 406 232 409 254 401 260 390 286 450 403 325 403 352 280 343 277 341 269 347 257 352 234 349 199 354 175 350 166Z',
    'M345 148 Q359 133 378 146 L379 153 375 166 386 169 400 186 408 187 406 192 402 195 405 202 401 201 407 244 406 254 400 258 390 286 449 403 323 403 352 280 343 277 342 269 349 257 354 234 349 201 354 175 350 166Z',
  ],
  [
    'M371 135 Q385 121 401 137 L401 154 412 156 419 168 426 172 436 202 437 241 432 257 427 259 426 246 421 250 423 280 452 403 336 403 374 278 373 235 375 226 357 229 343 223 335 216 342 211 351 207 354 212 364 201 367 178 378 160 374 153Z',
    'M372 135 Q385 121 402 137 L404 155 413 157 422 168 432 177 439 210 438 236 429 241 426 242 426 282 455 403 337 403 376 277 376 231 377 227 359 230 345 224 337 217 346 211 351 208 357 213 366 209 370 180 382 160 376 153Z',
  ],
  [
    'M391 146 Q406 127 420 142 L422 153 419 162 429 165 441 179 Q461 201 465 239 L462 250 464 264 459 268 456 267 457 259 452 254 449 261 435 286 472 405 342 405 397 270 399 240 379 238 362 236 355 237 354 228 365 220 371 223 386 217 394 201 392 199 397 184 405 169 398 161Z',
    'M404 151 Q422 137 435 154 L437 162 436 170 450 172 456 183 466 191 468 220 474 253 471 267 453 294 481 403 343 403 414 272 420 262 420 241 397 244 373 246 367 241 367 234 379 228 386 229 398 224 408 203 410 190 420 181 414 168Z',
  ],
  [
    'M409 154 Q424 135 440 155 L441 162 440 171 453 173 460 183 471 193 489 224 491 242 489 255 490 269 483 275 481 273 481 265 477 260 465 290 479 402 343 402 419 272 422 241 404 245 384 246 377 248 371 245 374 235 385 230 392 234 408 224 411 201 418 187 426 181 418 165Z',
    'M410 154 Q424 136 440 155 L442 162 440 171 453 173 461 183 470 190 475 225 479 251 478 260 462 296 481 402 343 402 421 274 423 242 403 245 384 247 377 248 371 244 374 235 385 231 392 234 409 224 412 201 418 187 426 181 418 165Z',
  ],
  [
    'M309 150 Q324 124 343 141 L348 148 359 148 373 155 Q390 163 403 201 L411 226 409 241 416 255 415 266 406 270 401 264 395 279 446 388 374 388 381 313 370 293 370 279 364 282 361 192 327 178 320 173 318 161Z',
    'M309 150 Q324 124 343 141 L348 151 354 152 378 167 382 172 390 173 393 181 386 183 402 225 404 246 396 270 393 278 447 388 374 388 381 313 370 293 370 279 364 282 361 192 327 178 320 173 318 161Z',
  ],
  [
    'M303 151 Q316 128 339 141 L341 150 351 154 371 175 382 197 384 212 379 217 371 219 374 231 370 243 368 247 359 196 339 191 332 185 322 181 311 175 311 164Z',
    'M303 151 Q316 128 339 141 L341 150 351 154 370 175 380 187 389 183 390 191 384 194 385 211 380 217 372 216 375 232 371 243 368 247 359 196 339 191 332 185 322 181 311 175 311 164Z',
  ],
];

// He hooks his hand over the upper door rail as he ducks in.
const fingers = 'M341 195 Q343 184 352 186 C360 189 363 195 361 200 L357 197 Q354 201 350 201 L343 200Z';
const sitting = [
  'M297 165 Q305 137 326 154 L329 168 338 169 350 177 357 196 359 236 353 246 310 231 295 243 282 246 283 238 288 235 306 204 305 184 301 184Z',
  'M297 165 Q305 137 326 154 L329 168 338 169 352 181 361 181 364 187 359 194 359 236 353 246 310 231 295 243 282 246 283 238 288 235 306 204 305 184 301 184Z',
];
const boot = 'M290 270 L309 270 310 300 314 309 313 316 322 328 322 350 270 350 270 325 293 317Z';

// Offsets put the fingertips on the painted handle at 0, 20 and 40 degrees
// and on the top rail at 75. At the end he settles behind the windscreen.
const shift = [[0,0], [43,0], [31,1], [21,2], [-6,5], [-3,5], [-15,6], [15,3], [-5,-1], [-3,8], [-7,11]];
const turnShift = [[0,0], [47,1], [29,3]];
// The one-armed halt is painted further right. Ease back to the shared stride.
const turnOffset = [42, 19, 8];

// Keep the soft contact from the walking sprite until the last boot lifts.
const footfall = [[474,374], [432,374], [428,378], [381,368], [389,372], [411,374], [424,377], [415,355], [353,347], [311,328]];
const turnFoot = [[458,371], [420,371], [411,377]];
function contact(turn, cel, variant, placement) {
  const [x,y] = placement ?? (turn ? turnFoot[cel] : footfall[cel]);
  const rx = cel < 7 ? 57 : 38;
  const alpha = cel < 8 ? .36 : cel === 8 ? .25 : .12;
  const input = Buffer.from(`<svg width="${rx * 2}" height="48" xmlns="http://www.w3.org/2000/svg">
    <radialGradient id="contact"><stop stop-color="#1b1009" stop-opacity="${alpha}"/><stop offset="1" stop-color="#1b1009" stop-opacity="0"/></radialGradient>
    <ellipse cx="${rx}" cy="24" rx="${rx}" ry="24" fill="url(#contact)"/>
  </svg>`);
  return {input, left: x - rx + (turn && variant ? turnOffset[cel] : 0), top: y - 24};
}

// Where the old window frame hid part of his coat, continue the folds down
// into the shadow behind the new glass. Only this narrow strip is exposed.
const beneath = [
  'M328 173 Q288 225 317 235 L339 257 380 245 371 197Z',
  'M328 176 Q298 200 306 218 L321 256 370 246 361 195Z',
  'M307 224 L298 262 348 272 357 236Z',
];
// Cloth seen through the hand-painted glass, clear of the old door rails.
const folds = [
  'M321 188 Q333 193 348 197 Q340 213 349 239 L331 244 Q301 233 311 204Z',
  'M322 195 Q339 200 350 206 L353 239 Q331 237 311 220 Q306 205 322 195Z',
];

function coat(cel, dx, dy) {
  const path = beneath[Math.min(cel - 7, 2)];
  const input = Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <linearGradient id="cloth" x2="0.7" y2="0.8"><stop stop-color="#80502a"/><stop offset="1" stop-color="#35261d"/></linearGradient>
    <path transform="translate(${dx} ${dy})" d="${path}" fill="url(#cloth)" stroke="#2e201b" stroke-width="2"/>
  </svg>`);
  return {input, top: 0, left: 0};
}

async function halt(way, suffix) {
  // Keep the walk's own last frame, with the same scale and root as hero-acts.py.
  const scale = h * k / 112 * 78 / walk[way].height;
  const strip = sharp(join(cels, 'halt_' + way + suffix + '.png'));
  const { width: full, height } = await strip.metadata();
  const input = await strip.extract({ left: full * 15 / 16, top: 0, width: full / 16, height })
    .resize(Math.round(walk.cellWidth * scale), Math.round(walk.cellHeight * scale), {fit: 'fill'}).png().toBuffer();
  return { input,
    left: Math.round(left + w * k * .5 + (1.83 + .28) * 32 * h * k / 112 - walk[way].footX * scale),
    top: Math.round(top + h * k * .76 + (1.83 - .28) * 16 * h * k / 112 - walk[way].footY * scale),
  };
}

async function layer(strip, cel, path, dx, dy, feather = 0) {
  const feet = cel === 1 ? '<rect x="357" y="279" width="133" height="122"/>'
    : cel < 5 ? '<rect x="350" y="276" width="140" height="125"/>'
    : cel < 7 ? '<rect x="395" y="274" width="120" height="127"/><rect x="430" y="267" width="68" height="10"/>' : '';
  const mask = Buffer.from(`<svg width="300" height="300" viewBox="240 120 300 300" xmlns="http://www.w3.org/2000/svg"><path d="${path}"/>${feet}</svg>`);
  const matte = feather ? await sharp(mask).blur(feather).png().toBuffer() : mask;
  const input = await strip.clone().extract({ left: cel * width + 240, top: 120, width: 300, height: 300 })
    .composite([{ input: matte, blend: 'dest-in' }]).png().toBuffer();
  return { input, left: 240 + dx, top: 120 + dy };
}

const angle = [0, 0, 0, 0, 0, 20, 40, 57, 75, 75, 75, 57, 40, 20, 0];

async function pose(renders, turn, strip, cel, variant, suffix) {
  const car = name => ({input: join(renders, name + '.png'), left, top});
  if (!cel) return [car('parked'), await halt(turn ? 'left' : 'up', suffix)];
  if (turn) {
    const [dx, dy] = turnShift[cel];
    const x = variant ? dx + turnOffset[cel] : dx;
    return [car('parked'), await layer(strip, cel, pivot[cel - 1][variant], x, dy)];
  }
  if (cel === 14) return [car('seated' + suffix)];
  const door = car('door-' + angle[cel]);
  if (cel >= 11) {
    // At this angle the shut door conceals his cheek. Keep his profile in
    // the opening until the slanted front post has swung back into place.
    const face = 'M297 165 Q305 137 326 154 L329 168 338 169 339 181 327 187 306 193 301 183Z';
    const profile = await layer(strip, 10, face, -4, 12, 1);
    profile.input = await sharp(profile.input).modulate({brightness: .75}).png().toBuffer();
    return [car('open-seated' + suffix), profile, door];
  }
  const [dx, dy] = variant && cel === 5 ? [-16, -2] : shift[cel];
  const paint = path => layer(strip, cel, path, dx, dy);
  const hero = await paint(cel <= 8 ? reach[cel][variant] : sitting[variant]);
  if (cel <= 4) return [car('parked'), hero];
  if (cel <= 6) return [car('open-parked'), door, hero];
  const layers = [coat(cel, dx, dy)];
  if (cel === 7) {
    // The old door stood more upright. Continue the painted waist and seam
    // to the new rail instead of letting the old edge show beside the latch.
    const waist = 'M363 183 L384 196 389 253 368 277 364 239Z';
    layers.push(await layer(strip, cel, waist, dx - 11, dy, 1.6));
  }
  layers.push(hero);
  if (cel < 9) layers.push(await layer(strip, cel, folds[cel - 7], dx, dy, 2.5));
  // The outside boot passes below the door, then disappears into the footwell.
  if (cel === 8) layers.push(await layer(strip, 10, boot, 58, 5));
  if (cel === 9) layers.push(await layer(strip, 10, boot, 16, -13));
  // Let his face and sleeve fall into the cab shadow before the seated render.
  if (cel >= 9) layers.push({
    input: {create: {width, height, channels: 4, background: {r: 47, g: 29, b: 25, alpha: cel === 9 ? .08 : .17}}},
    blend: 'atop',
  });
  const input = await blank(width, height).composite(layers).png().toBuffer();
  const pose = [car('open-parked'), {input, left: 0, top: 0}, door];
  if (cel === 8) pose.push(await paint(fingers));
  return pose;
}

// Six columns of visible bodywork in the lower door area. The first 30
// poses are the boarding strips, followed by both three-cel turns.
const sill = { x: 240, y: 172, w: 192, h: 144 };
const sheet = { width: 6 * sill.w, height: 6 * sill.h };
async function sillMask(atlas, index, [car, ...covers]) {
  // Subtract the actual moving layers, including the translucent glass.
  // The contact shadow belongs behind the car and is added only afterwards.
  const visible = await blank(width, height)
    .composite([car, ...covers.map(layer => ({ ...layer, blend: 'dest-out' }))])
    .extractChannel('alpha').raw().toBuffer();
  const offset = Math.floor(index / 6) * sill.h * sheet.width + index % 6 * sill.w;
  for (let y = 0; y < sill.h; y++) {
    const start = (sill.y + y) * width + sill.x;
    visible.copy(atlas, offset + y * sheet.width, start, start + sill.w);
  }
}

async function bake(renders, outputDir, turn, masks) {
  const columns = turn ? boardTurn.cels : board.columns;
  const rows = turn ? 1 : board.rowsPerVariant;
  const name = turn ? 'board_turn' : 'board';
  const cells = [];
  for (let variant = 0; variant < 2; variant++) {
    const suffix = variant ? '_one_arm' : '';
    const strip = sharp(join(cels, 'act_' + name + suffix + '.png'));
    for (let i = 0; i < (turn ? boardTurn.cels : board.cels); i++) {
      const layers = await pose(renders, turn, strip, i, variant, suffix);
      if (masks) await sillMask(masks, (turn ? 30 + 3 * variant : 15 * variant) + i, layers);
      if (i < footfall.length) layers.unshift(contact(turn, i, variant));
      const input = await blank(width, height).composite(layers).png().toBuffer();
      cells.push({ input, left: i % columns * width, top: (variant * rows + Math.floor(i / columns)) * height });
    }
  }
  const output = 'wagon_' + name + '.webp';
  const info = await blank(width * columns, height * rows * 2).composite(cells)
    .webp({quality: 90, effort: 5}).toFile(join(outputDir, output));
  console.log(output, info.width, info.height, info.size);
}

// Hand-register whole figures by the contact point of the boots. Each
// original 4 x 2 sheet uses the same grid, including the knotted sleeve.
// [source centre, crown, sole, target centre, sole, height]
const steps = [
  [226, 10, 434, 447, 375, 247], [661, 12, 432, 423, 378, 241],
  [1113, 14, 433, 411, 374, 233], [1533, 18, 434, 392, 373, 236],
  [220, 463, 877, 400, 377, 241], [657, 463, 877, 416, 380, 234],
  [1097, 465, 877, 401, 371, 226], [1537, 470, 876, 362, 353, 217],
];

async function breakdowns(renders, sprite) {
  const cells = [];
  const open = await cabinPatch(join(renders,'open-parked.png'));
  for (let variant = 0; variant < 2; variant++) {
    const suffix = variant ? '_one_arm' : '';
    const drawings = sharp(join(root, 'art/raw/hugo_board_ink' + suffix + '.png'));
    const strip = sharp(join(cels, 'act_board' + suffix + '.png'));
    const seated = await cabinPatch(join(renders, 'open-seated' + suffix + '.png'));
    const [,profile] = await pose(renders, false, strip, 11, variant, suffix);
    for (const [i,cel] of ink.after.entries()) {
      const degrees = (angle[cel] + angle[cel+1]) / 2;
      const door = {input: join(renders, 'door-' + degrees + '.png'), left, top};
      const layers = [];
      if (cel < steps.length) {
        const [cx, crown, sole, x, y, size] = steps[cel];
        const scale = size / (sole - crown);
        const {data,info} = await drawings.clone()
          .extract({left: cx - 148, top: crown - 6, width: 296, height: sole - crown + 12})
          .resize({height: Math.round(size + 12 * scale)}).blur(.55).png().toBuffer({resolveWithObject:true});
        const hero = {input: data, left: x - Math.round(info.width / 2), top: y - size - Math.round(6 * scale)};
        // Once the leading leg clears the sill it is inside the footwell.
        // The resting boot still casts a contact shadow outside the door.
        if (cel === 7) {
          const well = Buffer.from(`<svg width="${info.width}" height="${info.height}"
            viewBox="${hero.left} ${hero.top} ${info.width} ${info.height}" xmlns="http://www.w3.org/2000/svg">
            <path d="M288 272H357V325H288Z"/>
          </svg>`);
          hero.input = await sharp(data).composite([{input: well, blend: 'dest-out'}]).png().toBuffer();
        }
        layers.push(contact(false, cel, variant, [cel >= 6 ? x + 27 : x, y]));
        if (degrees) layers.push({input: open, left, top});
        if (degrees && cel < 6) layers.push(door);
        layers.push(hero);
        if (cel >= 6) layers.push(door);
      } else {
        layers.push({input: seated, left, top}, profile, door);
      }
      const frame = await blank(width, height).composite(layers).png().toBuffer();
      const input = await sharp(frame).extract({left: ink.x, top: ink.y, width: ink.w, height: ink.h}).png().toBuffer();
      cells.push({input, left: i % ink.columns * ink.w,
        top: (variant * ink.rowsPerVariant + Math.floor(i / ink.columns)) * ink.h});
    }
  }
  await sprite('wagon_board_ink', blank(ink.columns * ink.w, 2 * ink.rowsPerVariant * ink.h).composite(cells));
}

export async function bakeBoarding(renders, outputDir = sprites, sprite) {
  await makeDoors(renders);
  const masks = sprite && Buffer.alloc(sheet.width * sheet.height);
  await bake(renders, outputDir, false, masks);
  await bake(renders, outputDir, true, masks);
  if (sprite) {
    await breakdowns(renders, sprite);
    const white = sharp({ create: { ...sheet, channels: 3, background: '#fff' } });
    await sprite('wagon_sill', white.joinChannel(masks, { raw: { ...sheet, channels: 1 } }));
  }
}
