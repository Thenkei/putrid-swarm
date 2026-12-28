import type { EnemyTypeId } from '../core/types';
import { smoothstep } from '../core/math';
import gait from './mob-gaits.json';

// Centre of the last three rows of sole or paw on each painted gait cel,
// relative to the centre of its crop. The second bank is the reverse view.
const soles: Partial<Record<EnemyTypeId, readonly number[]>> = {
  shambler: [-23,-18,-15,-11,-10,-7,2,4,-17,-13,-11,-9,-8,-7,9,13,
    -14,-17,-17,-8,-8,-7,-5,-8,-13,-14,-12,-7,-8,-8,-8,-10],
  brute: [-23,-18,-13,-13,-12,-11,-15,-14,-14,-13,-12,-11,-9,-8,-10,-12,
    -19,-17,13,4,1,-5,-12,-16,-18,-1,14,11,4,-1,-9,-15],
  runner: [-11,3,27,49,-35,-30,-9,-25,-9,0,31,43,-33,-29,-9,-22,
    0,-13,-38,-39,-46,-20,-3,0,1,-15,-39,-45,-46,28,1,6],
  dog: [-47,-42,-37,-5,4,12,12,-50,-50,-51,-55,-55,-53,-52,-51,-50,
    -47,-13,-8,-12,-6,-7,-8,-48,-51,-54,-54,-55,-51,-48,-47,-47],
  boar: [-39,-39,-38,-35,-21,-20,-17,-8,13,13,-52,-56,-53,-50,-47,-43,
    -46,-39,2,-16,-12,-10,-8,-10,-13,-20,-39,-43,-43,-43,-44,-45],
  deer: [28,21,16,14,-18,-16,-25,-36,-54,-59,-61,-62,-62,-62,5,30,
    -56,17,16,14,-16,-15,-18,-36,-46,-50,-52,-56,-56,-56,-56,-56],
};

/** The signed offset in standing heights, after both the art and camera flips. */
export function supportAt(type: EnemyTypeId, index: number, mirror: boolean) {
  const x = soles[type]?.[index];
  return x === undefined ? undefined : (mirror ? -x : x) / gait.inkHeight;
}

const TAU = Math.PI * 2;
const compress = (t: number, peak: number, end: number) =>
  smoothstep(0, peak, t) * (1 - smoothstep(peak, end, t));

function flight(phase: number, push: number, land: number) {
  if (phase <= push || phase >= land) return 0;
  const t = (phase - push) / (land - push);
  return 4 * t * (1 - t);
}

/**
 * Motion between the authored keys. One cycle is two steps for a biped or
 * one bound for a quadruped. Return time since the last plant in steps,
 * so the landing shadow and kicked dirt can follow the same contact.
 */
export function strideBeat(type: EnemyTypeId, phase: number) {
  switch (type) {
    case 'shambler':
    case 'brute': {
      const step = (phase * 2) % 1;
      const heavy = type === 'brute';
      // He carries his weight over the first leg, then drags the second.
      const load = compress(step, heavy ? .19 : .14, heavy ? .63 : .5);
      const limp = heavy ? 1 : phase < .5 ? 1 : .45;
      return {
        step, up: 0,
        lean: (heavy ? .019 : .028) * Math.sin(TAU * phase) + .043 * load * limp,
        squash: 1 - load * limp * (heavy ? .083 : .048),
      };
    }
    case 'runner': {
      // The sprint already lifts the soles by up to 12 ink pixels. The
      // foot lands on cels 6 and 14, before the next knee comes through.
      const step = (phase * 2 + .25) % 1;
      const load = compress(step, .16, .51);
      return { step, up: .046 * flight(step, .56, 1),
        lean: .064 + .045 * load + .02 * Math.sin(TAU * phase), squash: 1 - .06 * load };
    }
    case 'dog':
    case 'boar':
    case 'deer': {
      const boar = type === 'boar', deer = type === 'deer';
      const landing = boar ? .81 : deer ? .91 : .88;
      const step = (phase + 1 - landing) % 1;
      const fore = compress(step, .115, .31);
      const hind = compress((phase + (boar ? .64 : .83)) % 1, .14, .32);
      const air = flight(phase, boar ? .58 : .43, landing);
      return {
        step, up: air * (boar ? .045 : deer ? .143 : .11),
        lean: (.094 * fore - .079 * hind) + .06 * air * Math.sin(TAU * (phase - .68)),
        squash: 1 - (boar ? .095 : .067) * fore - .049 * hind,
      };
    }
  }
}

/** A halted walker settles into a breathing rhythm without taking a step.
 * The hound scents the ground twice. The deer lifts its head to listen. */
export function waitingBeat(type: EnemyTypeId, seconds: number, seed: number) {
  const t = seconds * (.91 + seed * .18) + seed * 3;
  const breath = Math.sin(t * (type === 'runner' || type === 'dog' ? 5.4 : 3.2));
  const settle = smoothstep(0, .28, seconds);
  const look = t % 3.8;
  const sniff = type === 'dog' || type === 'boar';
  const alert = type === 'deer';
  const shift = sniff ? compress(look, .35, .76) + .72 * compress(look - .75, .24, .58)
    : compress(look, .38, 1.36);
  return {
    lean: settle * (.014 * breath + (sniff ? .068 : alert ? -.045 : .039) * shift),
    squash: 1 + settle * (.017 * breath + (sniff ? -.074 : alert ? .037 : -.024) * shift),
  };
}
