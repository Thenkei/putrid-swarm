import { hash2 } from './noise';

type Brush = CanvasRenderingContext2D;

/** A tight contact core and a soft edge through which the floor still shows. */
export function contactShadow(c: Brush, x: number, y: number, rx: number, ry: number, angle: number, opacity: number) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(rx, ry);
  const shade = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  shade.addColorStop(0, '#210f0c');
  shade.addColorStop(.52, '#29140fc4');
  shade.addColorStop(1, '#30140b00');
  c.globalAlpha *= opacity;
  c.fillStyle = shade;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

/** Bake a small illustration once, including broken pigment at the scale of the painted plates. */
export function paintProp(width: number, height: number, paint: (c: Brush) => void) {
  const tile = document.createElement('canvas');
  tile.width = width * 2;
  tile.height = height * 2;
  const c = tile.getContext('2d')!;
  c.scale(2, 2);
  c.translate(width / 2, height / 2);
  paint(c);
  const pixels = c.getImageData(0, 0, tile.width, tile.height);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const x = (i / 4) % tile.width, y = Math.floor(i / 4 / tile.width);
    const grain = 38 * (hash2(x, y, 23) - .5) + 32 * (hash2(x / 3, y / 3, 37) - .5);
    for (let k = i; k < i + 3; k++) data[k] = data[k]! + grain;
  }
  c.putImageData(pixels, 0, 0);
  return (ctx: Brush, x: number, y: number) => ctx.drawImage(tile, x - width / 2, y - height / 2, width, height);
}
