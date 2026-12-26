import type { Rng } from './rng';

/** In the painted aisle (480 × 200). All distances and hit tests are in the same units as the art. */
export const RELEASE = { x: 48, y: 112 } as const;
export const TILES = 182;
const DOOR = 408;
const SILL = 126;
export interface Obstacle { readonly x: number; readonly width: number; readonly height: number }
export interface Aisle { readonly sacks: Obstacle; readonly cart: Obstacle }
export interface Aim { readonly power: number; readonly loft: number }

export function recordAisle(rng: Rng, rim: number): Aisle {
  const x = rng.int(265, 381 - rim);
  const height = rng.int(56, 76) + 88 - rim;
  const width = Math.round(height * 1.14);
  return {
    cart: { x, width: rim, height: rim * 1.1 },
    sacks: { x: rng.int(108, x - width - 18), width, height },
  };
}

/** A heavy pressing drops quickly, the single flies fast, a thin LP hangs in the air.
 * Increasing power gives horizontal speed and loft gives the vertical impulse. */
const PRESSINGS = [
  { gravity: 625, speed: 440, radius: 21 },
  { gravity: 550, speed: 510, radius: 14 },
  { gravity: 420, speed: 400, radius: 19 },
] as const;

export const INITIAL_AIM: Aim = { power: 34, loft: 23 };

/** A small single can drop between the wires where an LP would catch the rim.
 * The aiming marks and the collision test must use the same clearance. */
export function basketOpening(cart: Obstacle, album: number) {
  const { radius } = PRESSINGS[album]!;
  return { left: cart.x + radius, right: cart.x + cart.width - radius, y: TILES - cart.height, radius };
}

export function recordThrow({ sacks, cart }: Aisle, album: number, { power, loft }: Aim) {
  const { gravity, speed } = PRESSINGS[album]!;
  const vx = 90 + (speed - 90) * power / 100;
  const vy = Math.sqrt(2 * gravity * 96) * loft / 100;
  const at = (t: number) => ({ x: RELEASE.x + vx * t, y: RELEASE.y - vy * t + gravity * t * t / 2 });
  const across = (x: number) => (x - RELEASE.x) / vx;
  // Time the disc crosses a height on the way down. Also check the front of a
  // stack: a low shot can hit its side, a high one can clear it altogether.
  const down = (y: number) => (vy + Math.sqrt(Math.max(0, vy * vy + 2 * gravity * (y - RELEASE.y)))) / gravity;
  const contact = ({ x, width, height }: Obstacle) => {
    const front = across(x);
    const top = TILES - height;
    if (at(front).y >= top) return front;
    const t = down(top);
    return t <= across(x + width) ? t : Infinity;
  };
  const floor = down(TILES);
  const flour = contact(sacks);
  // The mesh ends above the wheels. A disc skimming under it won't make the stack ring.
  const mesh = contact(cart);
  const baskets = mesh < floor && at(mesh).y <= TILES - cart.height * 0.21 ? mesh : Infinity;
  const door = across(DOOR);
  const time = Math.min(floor, flour, baskets, door);
  const hit = time === flour ? 'flour' : time === baskets ? 'baskets' :
    time === floor ? 'floor' : at(time).y < SILL ? 'window' : 'door';
  const opening = basketOpening(cart, album);
  const x = at(time).x;
  const rim = hit === 'baskets' && (x < opening.left || x > opening.right);
  return { hit, time, at, rim } as const;
}
