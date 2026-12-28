// The registration comes from the seated drawing (620 x 475). Keep its
// bodywork and tyre contacts intact all the way through the latch.
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const width = 480, height = 363;
const outline = 'M331 289 L365 192 417 172 435 245 438 258 Q440 305 432 338 L340 379 335 297Z';
const wheel = 'M276 248 L283 235 Q296 222 325 234 L317 258 312 264Z';
const glass = 'M345 263 L369 201 Q370 198 375 196 L406 183 Q412 180 414 188 L425 237 Q426 241 422 243 L375 264 Q361 258 345 263Z';
const mirror = 'M337 279 L340 269 347 265 Q350 258 357 260 L377 264 Q383 265 382 270 L381 283 Q380 288 374 287 L350 283 346 280Z';

function plate(content) {
  const svg = `<svg width="${width * 2}" height="${height * 2}" viewBox="0 0 ${width} ${height}"
    xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
    <g transform="translate(8 1) scale(${464 / 620})" stroke-linejoin="round" stroke-linecap="round">
      ${content}
    </g></svg>`;
  return sharp(Buffer.from(svg)).resize(width, height).png().toBuffer();
}

// Only borrow the upholstery, bare wheel and dashboard. The source painting
// has different body proportions, so register the two panes individually.
function windows(empty) {
  return plate(`
    <clipPath id="wheel"><path d="${wheel}"/></clipPath>
    <clipPath id="driver"><path d="${glass}"/></clipPath>
    <g clip-path="url(#wheel)">
      <image xlink:href="${empty}" x="1" y="3" width="617" height="482" preserveAspectRatio="none"/>
    </g>
    <g clip-path="url(#driver)">
      <image xlink:href="${empty}" x="3" y="3" width="608" height="486" preserveAspectRatio="none"/>
    </g>`);
}

// With the red door removed we can see the jamb, seat cushion and footwell.
// Keep the original seated figure visible through the top of the opening.
function interior(occupied) {
  return plate(`
    <linearGradient id="lining" x2=".8" y2=".6">
      <stop stop-color="#130e10"/><stop offset="1" stop-color="#543427"/>
    </linearGradient>
    <linearGradient id="leather" x2="0" y2="1">
      <stop stop-color="#94532d"/><stop offset=".55" stop-color="#643b26"/><stop offset="1" stop-color="#281c1a"/>
    </linearGradient>
    <clipPath id="well"><path d="${outline}"/></clipPath>
    <g clip-path="url(#well)">
      <path d="M335 288 L344 261 358 261 373 263 425 238 444 247 440 382 325 382Z" fill="url(#lining)"/>
      <path d="M344 262 Q366 265 379 259 L425 239 432 303 385 318 347 308Z"
        fill="url(#leather)" stroke="#382319" stroke-width="2"/>
      <path d="M357 259 L346 296 M369 257 L358 297 M389 254 L376 298 M404 247 L394 291 M417 243 L410 289"
        fill="none" stroke="#462314" stroke-width="1.5" opacity=".8"/>
      ${occupied ? `<path d="M354 261 Q380 264 419 242 L414 279 385 301 351 294Z" fill="#55321e"/>
        <path d="M359 265 Q384 268 404 256 Q401 261 390 264 C396 267 397 270 407 270
        L410 282 Q392 275 369 287 Q393 273 360 281Z" fill="#835425"/>
        <path d="M358 264 Q383 268 405 256 M390 268 Q394 271 403 272 M369 287 Q381 278 397 279"
        fill="none" stroke="#301f17" stroke-width="1.7"/>` : ''}
      <path d="M351 298 Q381 285 399 279 L428 289 Q429 303 423 309 L365 330 Q353 328 351 315Z"
        fill="url(#leather)" stroke="#251818" stroke-width="3"/>
      <path d="M354 304 L371 312 425 292 M380 288 L398 301 M393 284 L410 296"
        fill="none" stroke="#b37c50" stroke-opacity=".65"/>
      <path d="M336 328 Q354 310 378 315 L417 328 355 360Z" fill="#261b19"/>
      <path d="M356 265 L337 278" stroke="#2b2224" stroke-width="7"/>
      <ellipse cx="350" cy="266" rx="8" ry="17" transform="rotate(32 350 266)"
        fill="none" stroke="#1b1519" stroke-width="4"/>
      <path d="M369 199 L410 181 425 240 429 306 425 331 346 368 339 293Z"
        stroke="#221514" stroke-width="8" fill="none"/>
    </g>
    <path d="${outline}" stroke="#271b19" stroke-width="3" fill="none"/>
    <path d="M333 286 L366 193 416 174 433 246 436 259 Q436 309 430 336 L342 377"
      stroke="#b36b27" stroke-width="3" fill="none"/>
    <path d="M366 194 L415 175 M434 255 L433 289 M348 373 L426 338" fill="none" stroke="#ffca67"/>
    <path d="M430 263 L435 262 434 274 430 275Z" fill="#ad8860" stroke="#3b241b"/>
  `);
}

function front(source, degrees) {
  // Orthographic projection of a panel swinging out around the forward seam.
  const a = degrees * Math.PI / 180;
  const x = Math.cos(a) + Math.sin(a);
  const y = .43 * (1 - Math.cos(a) + Math.sin(a));
  return plate(`
    <defs>
      <image id="paint" xlink:href="${source}" width="620" height="475"/>
      <clipPath id="panel"><path clip-rule="evenodd" d="${outline} ${glass}"/></clipPath>
      <clipPath id="window"><path d="${glass}"/></clipPath>
      <clipPath id="wing"><path d="${mirror}"/></clipPath>
      <linearGradient id="sky" x2=".95" y2=".6">
        <stop stop-color="#acb6c4" stop-opacity=".42"/><stop offset=".46" stop-color="#817779" stop-opacity=".26"/>
        <stop offset="1" stop-color="#323641" stop-opacity=".43"/>
      </linearGradient>
    </defs>
    <g transform="translate(333 0) matrix(${x} ${y} 0 1 0 0) translate(-333 0)">
      <path d="${outline}" stroke="#291817" stroke-width="2.6" fill="none"/>
      <use xlink:href="#paint" clip-path="url(#panel)"/>
      <path d="${glass}" fill="url(#sky)" stroke="#24191b" stroke-width="2.4"/>
      <g clip-path="url(#window)">
        <path d="M375 180 L348 282 M390 180 L362 283" stroke="#c3d9e7" stroke-width="9" opacity=".14"/>
        <path d="M386 180 L360 278" stroke="#efe2c8" opacity=".42"/>
      </g>
      <use xlink:href="#paint" clip-path="url(#wing)"/>
      <path d="M338 295 L342 376" stroke="#eda068" opacity=".86"/>
    </g>`);
}

// New drawings sit over the parked car. Only replace the door opening
// and the wheel behind the glass so the original body paint stays put.
export async function cabinPatch(open) {
  const mask = await plate(`<path d="${outline} ${wheel}" stroke="black" stroke-width="5"/>`);
  return sharp(open).composite([{input: mask, blend: 'dest-in'}]).png().toBuffer();
}

export async function makeDoors(renders) {
  const path = name => join(renders, name + '.png');
  const embed = async name => 'data:image/png;base64,' + (await readFile(path(name))).toString('base64');
  const source = await embed('seated-source');
  const empty = await windows(await embed('empty-source'));
  await sharp(path('seated')).composite([{input: empty}]).png().toFile(path('parked'));
  for (const name of ['parked', 'seated', 'seated_one_arm']) {
    const input = await interior(name !== 'parked');
    await sharp(path(name)).composite([{input}]).png().toFile(path('open-' + name));
  }
  for (const degrees of [10, 20, 30, 40, 48.5, 57, 66, 75]) {
    const image = await front(source, degrees);
    await sharp(image).toFile(path('door-' + degrees));
  }
}
