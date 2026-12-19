import sharp from 'sharp';

// Cels are cutouts before registration. Keep the paint inside the glass, in
// source pixels, so the two variants still share the entire body and pivot.
const side = `
  <path fill="#392f2c" d="M354 245 Q363 253 373 249 L397 243 402 248 374 262 358 259 350 259Z"/>
  <path fill="#57412f" d="M354 247 363 253 375 258 370 261 359 258 351 258Z"/>
  <path fill="#936231" d="M355 245 363 251 370 253 380 248 388 242 380 252 369 257 361 254Z"/>
  <path fill="#c59449" d="M363 252 373 251 366 254Z"/>
  <path fill="#3c3028" d="M352 255 360 258 362 257 373 259 380 256 374 261 364 259Z"/>
  <path fill="#aa7134" stroke="#38271e" stroke-width="1.2"
    d="M407 235 Q408 239 402 245 L397 250 391 251 386 256 381 253 383 247 389 241 395 238"/>
  <path fill="#6c4221" d="M388 246 399 241 393 246 400 245 391 249 385 248Z"/>
  <path fill="#e7ae56" d="M386 246 Q392 239 398 240Z M393 247 402 243 398 246Z"/>
  <path fill="#56341f" stroke="#2b2220" stroke-width=".8" d="M384 246 Q386 250 392 250 L390 252 Q384 252 382 248Z"/>
  <path fill="#c28941" stroke="#312221" stroke-width="1" d="M383 249 389 252 385 256 380 255 379 252Z"/>
  <path fill="#edb85e" d="M384 250 386 252 381 254Z M388 248 390 249 388 249Z"/>
  <path fill="#302b28" d="M384 252 385 255 382 254Z"/>
  <path fill="#84736a" opacity=".22" d="M388 240 400 236 389 254 378 258Z"/>
  <path fill="#604b3d" d="M318 242 325.6 247 321.5 258 307 254 313 250Z"/>
  <path fill="#413633" d="M316 246 323 249 320 257 310 254Z"/>
  <path fill="#bbaea4" opacity=".27" d="M320 242 325 246 321 258 309 254Z"/>
`;

// For each pose, the silhouette of the concealed glove and wrist, the arc
// of the rim BEHIND that hand, and the position of the folded jacket cuff.
// A null cuff is hidden by the windscreen pillar. Never mirror a pose.
const poses = {
  c50: ['M408 174 414 171 Q422 169 429 181 L432 183 422 189 413 185 405 177Z',
    'M403 180 Q421 165 429 190', [394,173,-42,.7]],
  c51: ['M420 153 428 150 Q437 149 442 162 L438 168 421 163 414 161Z',
    'M413 169 Q429 144 438 168', [405,155,-43,.68]],
  c52: ['M423 137 433 133 Q443 132 445 144 L439 149 428 145 416 143Z',
    'M424 148 Q435 125 441 149', [413,142,-50,.65]],
  c53: ['M438 125 Q445 124 446 135 L442 139 436 135 434 132Z',
    'M431 135 Q441 120 443 139', [414,138,-54,.59]],
  c10: ['M322 254 Q325 248 332 247 L341.6 255 337.2 269.8 331 266 326 265 322 260Z',
    'M318 244 Q334 253 339 271', [376, 255, 0]],
  c11: ['M316 253 Q320 248 325 246 L337.6 255 335.1 266 334 269 325 265 321 264 316 257Z',
    'M311 243 Q329 253 337 271', [371, 254, -8]],
  c12: ['M306 251 Q311 243 316 243 Q325 246 329 256 327.3 266 320 262 313 261 306 255Z',
    'M302 239.8 Q320 247 329 267', null],
  c13: ['M293 248 L302 241 Q310 242 316 256 L314 260 296 257Z',
    'M289 239 Q309 246 314 266', [316,248,-13]],
  c20: ['M287 246 Q292 238 296 237 L310 250 309 258 295 255 287 250Z',
    'M282 235 Q298 240 309 259', [306,242,-12]],
  c01: ['M270 231 Q275 222 280 223 Q291 225 293 241 L278 240 270 234Z',
    'M265 223 Q283 227 291 246', [292,228,-15]],
  c21: ['M286 237 Q290 231 296 230 Q304 231 312 243 L311 249 294 248 286 241Z',
    'M280 231 Q301 235 308 253', [311,236,-22]],
  c22: ['M323 231 Q327 221 333 222 Q343 225 348 239 L346 240 331 239 323 235Z',
    'M319 224 Q336 226 345 244', [344,228,-21]],
  c23: ['M351 230 Q355 221 361 221 L375 232 374 239 360 238 351 234Z',
    'M345 223 Q363 225 371 243', [370,226,-20]],
  c02: ['M342 220 L347 213 Q357 212 364 226 L362 230 351 231 343 225Z',
    'M337 215 Q354 215 362 234', [352,210,-28]],
  c30: ['M360 214 364 205 Q377 204 386 219 L383 222 372 223 362 218Z',
    'M355 208 Q374 207 383 225', [369,202,-29]],
  c31: ['M376 210 380 202 Q393 199 400 214 L398 217 386 219 376 213Z',
    'M372 204 Q391 203 397 222', [383,200,-28]],
  c32: ['M394 206 399 196 Q409 194 415 207 L414 214 402 213 395 209Z',
    'M390 200 Q406 197 414 217', [400,193,-33]],
  c33: ['M411 202 415 193 Q426 191 431 206 L430 209 421 211 412 207Z',
    'M407 196 Q426 194 429 215', [406,188,-34,.78]],
  c03: ['M414 206 416 195 Q426 194 432 202 L433 209 425 213 415 209Z',
    'M411 200 Q427 197 433 216', [409,191,-36,.78]],
  c40: ['M412 197 416 186 Q426 185 431 196 L431 201 423 203 411 199Z',
    'M409 191 Q424 188 430 206', [405,181,-36,.78]],
  c41: ['M420 195 423 186 Q436 184 440 198 L439 203 431 204 421 200Z',
    'M417 190 Q432 187 440 207', [411,182,-36,.76]],
  c42: ['M420 195 424 184 Q436 184 441 197 L439 201 434 203 421 200Z',
    'M416 189 Q432 186 440 206', [411,181,-36,.75]],
  c43: ['M427 195 430 184 Q442 184 447 198 L445 201 436 201 426 199Z',
    'M425 190 Q440 186 445 205', [418,181,-37,.74]],
};

function sleeve([x, y, angle, scale = 1]) {
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})" stroke-linejoin="round">
    <path d="M-5 -3 Q-4 -6 2 -6 L5 -4 3 0 5 4 2 6 -4 5 -3 1Z" stroke="#38241f" stroke-width=".9" fill="#93602d"/>
    <path d="M-4 -2 Q-1 -5 3 -5 L1 -2 4 -4 2 0 -2 -1Z M-1 2 2 3 0 5 -3 4Z" fill="#ce9848"/>
    <path d="M-4 -1 3 0 4 2 -3 1Z" fill="#563722" stroke="#39261f" stroke-width=".7"/>
    <path d="M-3 -1.5 2 -.5 -1 0Z M-2 2 0 3 -3 4Z" fill="#f3c375"/>
    <path d="M-2 1 1 2 -1 5Z" fill="#714121"/>
  </g>`;
}

function front(tag) {
  const [hand, wheel, cuff] = poses[tag];
  const distant = tag.startsWith('c5');
  return `
    <defs>
      <clipPath id="wrist"><path d="${hand}"/></clipPath>
      <linearGradient id="shadow" x1="0" x2="0.2" y1="0" y2="1">
        <stop stop-color="${distant ? '#424051' : '#70502b'}"/><stop offset="1" stop-color="#302a29"/>
      </linearGradient>
    </defs>
    ${cuff ? sleeve(cuff) : ''}
    <g clip-path="url(#wrist)">
      <path d="${hand}" fill="url(#shadow)" stroke="${distant ? '#413a3b' : '#553f2c'}" stroke-width="2"/>
      <g fill="none" stroke-linecap="round">
        <path d="${wheel}" stroke="#191618" stroke-width="${distant ? 6.6 : 8}"/>
        <path d="${wheel}" stroke="#353133" stroke-width="${distant ? 4.7 : 5.6}"/>
        <path d="${wheel}" stroke="#605555" transform="translate(.8 -1.1)" stroke-width="2"/>
        <path d="${wheel}" stroke="#96837a" transform="translate(1.3 -1.7)" stroke-width=".6"/>
      </g>
    </g>`;
}

export async function oneArmCel(tag, png) {
  const art = sharp(png);
  const { width, height } = await art.metadata();
  const paint = tag === 'c00' ? side : front(tag);
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${paint}</svg>`);
  // Composite only under the strokes. A full alpha premultiply/unpremultiply
  // would also change unrelated antialiased pixels on the vehicle outline.
  const data = await art.ensureAlpha().raw().toBuffer();
  const mask = await sharp(svg).ensureAlpha().raw().toBuffer();
  for (let i = 0; i < data.length; i += 4) {
    if (!mask[i + 3]) continue;
    const alpha = mask[i + 3] / 255;
    for (let c = i; c < i + 3; c++) data[c] = Math.round(data[c] * (1 - alpha) + mask[c] * alpha);
  }
  return sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer();
}
