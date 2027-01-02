import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { calmMotion } from '../engine/motion';
import { animate } from '../engine/moving-picture';
import { drawLance, LANCE_SECONDS, lanceLight, SPITS_AT, type LanceFire } from '../render/lance-flame';
import type { PaintedRoom } from './painted-room';
import './lance-try.css';

/** What the canvas of the flame covers of the painting of the kitchen (1280x540), and its pixels for each of the painting's. */
const ROOM = { w: 1280, h: 540 } as const, VIEW = { x: 620, y: 90, w: 260, h: 200 } as const, FINE = 2;
/** The time that passes is written over the middle of the picture (lived-scene.css): the match is struck as it goes. */
const WAITS = 1.05;
/** What each fire throws on the room: its colour, where it comes from and how far it goes on the painting, its strength, and how much it makes the rest fall back. */
interface Light { readonly colour: string; readonly from: string; readonly reach: string; readonly glow: number; readonly gloom: number }
const LIGHTS: Readonly<Record<LanceFire, Light>> = {
  crown: { colour: '#2a5596', from: '64.4% 46%', reach: '15% 34%', glow: .8, gloom: .16 },
  pilot: { colour: '#5a4a34', from: '63.9% 46%', reach: '7% 16%', glow: .7, gloom: 0 },
  spit: { colour: '#8f611f', from: '59% 41%', reach: '38% 90%', glow: .95, gloom: .6 },
};

/** The setting Hugo has just tried burns at the end of the lance for as long as he leaves the gas on. */
export function tryLance(room: PaintedRoom, fire: LanceFire): void {
  if (calmMotion()) return;
  const canvas = el('canvas', { class: 'lance-flame' }), ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.width = VIEW.w * FINE;
  canvas.height = VIEW.h * FINE;
  Object.assign(canvas.style, {
    left: VIEW.x / ROOM.w * 100 + '%', top: VIEW.y / ROOM.h * 100 + '%', width: VIEW.w / ROOM.w * 100 + '%', height: VIEW.h / ROOM.h * 100 + '%',
  });
  const light = LIGHTS[fire];
  const gloom = el('i', { class: 'lance-gloom' }), glow = el('i', { class: 'lance-glow' });
  for (const [name, value] of [['--fire', light.colour], ['--from', light.from], ['--reach', light.reach]] as const) glow.style.setProperty(name, value);
  const laid = [gloom, glow, canvas];
  for (const node of laid) node.setAttribute('aria-hidden', 'true');
  room.image.after(...laid);
  const stop = animate(canvas, (seconds, dt) => {
    const at = seconds - WAITS;
    if (at >= LANCE_SECONDS[fire]) {
      stop();
      for (const node of laid) node.remove();
      return;
    }
    if (fire === 'spit' && at >= SPITS_AT && at - dt < SPITS_AT) audio.play('epic_flare', .55);
    const level = lanceLight(fire, at);
    gloom.style.opacity = (light.gloom * level).toFixed(3);
    glow.style.opacity = (light.glow * level).toFixed(3);
    ctx.setTransform(FINE, 0, 0, FINE, -VIEW.x * FINE, -VIEW.y * FINE);
    ctx.clearRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
    drawLance(ctx, fire, at);
  });
}
