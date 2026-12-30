// The toggle painted on the receiver, made to work: a lever thrown up to OK by a click, a drag or the keyboard,
// and the pilot lamp above it. Drawn over its own patch of the painting so that it sits in the picture.

import rackUrl from '../render/epic-relay-rack.webp';
import { clamp01, smoothstep } from '../core/math';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { calmMotion } from '../render/lighting';

/** The patch of the painting (1600 × 734) the switch is drawn on: the toggle and its lamp. */
const AREA = { x: 1344, y: 372, w: 120, h: 196 } as const;
/** The nut the lever comes out of, the painted lever to hide, the clean panel copied over it, and the lamp. */
const PIVOT = { x: 1421, y: 494 } as const;
const PAINTED_LEVER = { x: 1408, y: 449, w: 27, h: 38 } as const;
const CLEAN_PANEL = { x: 1385, y: 449 } as const;
const LAMP = { x: 1421, y: 436, r: 8.5 } as const;
const LEVER_UP = 34, LEVER_DOWN = 30;
const SCALE = 2;
/** How far up (in CSS pixels, against the lever's travel) a drag must go for the lever to be thrown. */
const DRAG_TRAVEL = 26;

export interface RelaySwitch {
  readonly root: HTMLButtonElement;
  /** The control the hand is wanted on: the lever lights up when it is its turn. */
  want(wanted: boolean): void;
  /** Thrown too early: up most of the way, and back down on its spring. */
  spring(): void;
  /** Thrown and held on OK: the lever seats and the lamp takes. */
  hold(): void;
  /** `guide` is the pulse, 0 to 1, that the control wanted next follows. */
  tick(dt: number, guide: number): void;
}

/** `thrown` selects whether the lever springs back or holds. */
export function relaySwitch(describedBy: string, thrown: () => void): RelaySwitch {
  const still = calmMotion();
  const art = new Image();
  art.decoding = 'async';
  art.src = rackUrl;
  const canvas = el('canvas');
  canvas.width = AREA.w * SCALE;
  canvas.height = AREA.h * SCALE;
  canvas.setAttribute('aria-hidden', 'true');
  // « OK » on a strip of tape beside the lever's top position, like the tapes over the sliders.
  const tape = el('span', { class: 'relay-switch-tape', text: 'OK' });
  tape.setAttribute('aria-hidden', 'true');
  const root = el('button', { class: 'relay-switch' }, [canvas, tape]);
  root.type = 'button';
  root.setAttribute('role', 'switch');
  root.setAttribute('aria-checked', 'false');
  root.setAttribute('aria-label', L('Interrupteur du relais, sur OK pour émettre', 'Relay switch, up to OK to transmit'));
  root.setAttribute('aria-describedby', describedBy);
  const ctx = canvas.getContext('2d');
  /** 0 down, 1 up on OK. */
  let lift = 0, lamp = 0, held = false, time = 0;
  let wanted = false, lit = 0;
  let spring: { at: number; from: number; peak: number } | null = null;
  let seat: { at: number; from: number } | null = null;
  let drag: { pointerId: number; y: number } | null = null;
  let dragged = false;

  function leverTip(at: number): { x: number; y: number; reach: number } {
    // Seen from the front, the lever shortens as it passes through the middle, then grows again on the other side.
    const s = Math.cos(Math.PI * at);
    return { x: PIVOT.x + 1.5 * s, y: PIVOT.y + (s > 0 ? LEVER_DOWN : LEVER_UP) * s, reach: Math.abs(s) };
  }

  function paint() {
    if (!ctx || !art.complete || !art.naturalWidth) return;
    ctx.setTransform(SCALE, 0, 0, SCALE, -AREA.x * SCALE, -AREA.y * SCALE);
    ctx.clearRect(AREA.x, AREA.y, AREA.w, AREA.h);
    ctx.drawImage(art, AREA.x, AREA.y, AREA.w, AREA.h, AREA.x, AREA.y, AREA.w, AREA.h);
    // The painted lever is always up: a strip of bare panel from beside it goes over it, feathered in three passes.
    for (const [inset, alpha] of [[0, .45], [2, .7], [4, 1]] as const) {
      ctx.globalAlpha = alpha;
      ctx.drawImage(art, CLEAN_PANEL.x + inset, CLEAN_PANEL.y + inset, PAINTED_LEVER.w - inset * 2, PAINTED_LEVER.h - inset * 2,
        PAINTED_LEVER.x + inset, PAINTED_LEVER.y + inset, PAINTED_LEVER.w - inset * 2, PAINTED_LEVER.h - inset * 2);
    }
    ctx.globalAlpha = 1;
    paintLamp();
    paintLever();
  }

  function paintLamp() {
    if (!ctx) return;
    ctx.save();
    // Brass bezel, then the glass: dark green when off, lit from inside when on.
    const bezel = ctx.createRadialGradient(LAMP.x - 3, LAMP.y - 3, 1, LAMP.x, LAMP.y, LAMP.r + 3.5);
    bezel.addColorStop(0, '#d8b77a'); bezel.addColorStop(.7, '#8a6a3c'); bezel.addColorStop(1, '#2e2414');
    ctx.fillStyle = bezel;
    ctx.beginPath(); ctx.arc(LAMP.x, LAMP.y, LAMP.r + 3.5, 0, Math.PI * 2); ctx.fill();
    const glass = ctx.createRadialGradient(LAMP.x - 2.5, LAMP.y - 2.5, .5, LAMP.x, LAMP.y, LAMP.r);
    glass.addColorStop(0, mix('#3f5a45', '#f2ffe8', lamp));
    glass.addColorStop(.45, mix('#1d3524', '#7dff8e', lamp));
    glass.addColorStop(1, mix('#0b1a10', '#1f9a3e', lamp));
    ctx.fillStyle = glass;
    ctx.beginPath(); ctx.arc(LAMP.x, LAMP.y, LAMP.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${.35 - .2 * lamp})`;
    ctx.beginPath(); ctx.ellipse(LAMP.x - 3, LAMP.y - 3.4, 2.6, 1.5, -.6, 0, Math.PI * 2); ctx.fill();
    if (lamp > 0) {
      ctx.globalCompositeOperation = 'screen';
      const halo = ctx.createRadialGradient(LAMP.x, LAMP.y, 2, LAMP.x, LAMP.y, 34);
      halo.addColorStop(0, `rgba(150,255,160,${.75 * lamp})`);
      halo.addColorStop(.35, `rgba(70,210,105,${.3 * lamp})`);
      halo.addColorStop(1, 'rgba(30,120,60,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(LAMP.x - 34, LAMP.y - 34, 68, 68);
    }
    ctx.restore();
  }

  function paintLever() {
    if (!ctx) return;
    const tip = leverTip(lift);
    ctx.save();
    ctx.lineCap = 'round';
    if (lit > 0) {
      // Its turn: a light in the shape of the lever, and nothing else on the panel.
      ctx.save();
      ctx.shadowColor = `rgba(255,226,163,${lit})`;
      ctx.strokeStyle = `rgba(255,226,163,${.6 * lit})`;
      // One pass of shadow is too thin to be seen on the painted metal.
      for (const [width, blur] of [[9, 26], [9, 26], [9, 16], [9, 16], [9, 8]] as const) {
        ctx.lineWidth = width;
        ctx.shadowBlur = blur * SCALE;
        ctx.beginPath(); ctx.moveTo(PIVOT.x, PIVOT.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
      }
      ctx.restore();
    }
    // A soft shadow down and to the right, the way the lamp on the bench throws the painted one.
    ctx.strokeStyle = 'rgba(10,12,8,.45)';
    ctx.lineWidth = 7.5;
    ctx.beginPath(); ctx.moveTo(PIVOT.x + 3, PIVOT.y + 3); ctx.lineTo(tip.x + 5, tip.y + 5); ctx.stroke();
    // Worn chrome, warm like the rest of the set: dark edges, a pale streak down the middle.
    const across = ctx.createLinearGradient(PIVOT.x - 5, 0, PIVOT.x + 5, 0);
    across.addColorStop(0, '#3a3226'); across.addColorStop(.35, '#d9cbb0'); across.addColorStop(.6, '#8e8169'); across.addColorStop(1, '#2b251b');
    ctx.strokeStyle = across;
    ctx.lineWidth = 6.5;
    ctx.beginPath(); ctx.moveTo(PIVOT.x, PIVOT.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
    const ball = ctx.createRadialGradient(tip.x - 1.8, tip.y - 1.8, .4, tip.x, tip.y, 5.4);
    ball.addColorStop(0, '#f3e7cd'); ball.addColorStop(.55, '#9b8c70'); ball.addColorStop(1, '#3b3225');
    ctx.fillStyle = ball;
    ctx.beginPath(); ctx.arc(tip.x, tip.y, 3.2 + 2 * tip.reach, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  const throwIt = () => {
    if (held || spring || drag) return;
    thrown();
  };
  root.addEventListener('click', event => {
    if (dragged && event.detail > 0) return;
    throwIt();
  });
  root.addEventListener('keydown', event => {
    if (event.key !== 'ArrowUp') return;
    event.preventDefault();
    throwIt();
  });
  root.addEventListener('pointerdown', event => {
    if (held || spring || drag || !event.isPrimary || event.button !== 0) return;
    dragged = false;
    drag = { pointerId: event.pointerId, y: event.clientY };
    // Whatever the pointer: a pen released off the lever would otherwise leave the drag open, and an
    // open drag refuses the click and the key as well.
    root.setPointerCapture(event.pointerId);
  });
  root.addEventListener('pointermove', event => {
    if (drag?.pointerId !== event.pointerId) return;
    lift = clamp01((drag.y - event.clientY) / DRAG_TRAVEL);
    paint();
  });
  function release(event: PointerEvent, submitted: boolean) {
    if (drag?.pointerId !== event.pointerId) return;
    const distance = drag.y - event.clientY;
    drag = null;
    dragged = !submitted || Math.abs(distance) > 4;
    lift = submitted && dragged ? clamp01(distance / DRAG_TRAVEL) : 0;
    if (lift >= .5) throwIt();
    else if (!still && lift > 0) spring = { at: time - .09, from: lift, peak: lift };
    else lift = 0;
    paint();
  }
  root.addEventListener('pointerup', event => release(event, true));
  root.addEventListener('pointercancel', event => release(event, false));
  root.addEventListener('lostpointercapture', event => release(event, false));
  if (art.complete) paint();
  else void art.decode().then(paint, () => {});

  return {
    root,
    want(now) {
      wanted = now && !held;
      root.dataset.want = String(wanted);
    },
    spring() {
      if (still) { lift = 0; paint(); return; }
      spring = { at: time, from: lift, peak: Math.max(lift, .66) };
    },
    hold() {
      held = true;
      wanted = false;
      if (!still) seat = { at: time, from: lift };
      root.dataset.want = 'false';
      root.setAttribute('aria-checked', 'true');
      root.setAttribute('aria-disabled', 'true');
      if (still) { lift = 1; lamp = 1; paint(); }
    },
    tick(dt, guide) {
      time += dt;
      const light = wanted ? guide : 0, relit = light !== lit;
      lit = light;
      if (spring) {
        const age = time - spring.at;
        const peak = spring.peak;
        const bounce = .085 * Math.sin(Math.PI * smoothstep(.21, .36, age));
        lift = age < .09 ? spring.from + (peak - spring.from) * smoothstep(0, .09, age)
          : peak * (1 - smoothstep(.09, .25, age)) + bounce;
        if (age >= .36) spring = null;
        paint();
      } else if (seat) {
        const age = time - seat.at;
        lift = seat.from + (1 - seat.from) * smoothstep(0, .11, age);
        lamp = .28 * smoothstep(.11, .26, age) + .72 * smoothstep(.32, .67, age);
        if (age >= .67) seat = null;
        paint();
      } else if (relit) paint();
    },
  };
}

function mix(from: string, to: string, t: number): string {
  const a = parseInt(from.slice(1), 16), b = parseInt(to.slice(1), 16);
  const channel = (shift: number) => Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t);
  return `rgb(${channel(16)},${channel(8)},${channel(0)})`;
}
