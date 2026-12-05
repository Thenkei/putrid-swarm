import doorUrl from '../assets/camper-back-door.webp';
import sillUrl from '../assets/camper-broken-sill.webp';
import { el } from '../engine/dom';
import { line } from '../engine/i18n';
import { calmMotion } from '../render/lighting';
import './camper-door.css';

type DoorPose = 'holding' | 'bracing' | 'watching' | 'stepping' | 'inside' | 'empty';
const CEL: Record<DoorPose, number> = { holding: 0, bracing: 1, watching: 0, stepping: 1, inside: 2, empty: 3 };
const WIDTH = 420, HEIGHT = 280;
const IMPACT_SECONDS = .42;

/** The exterior and the interior insert share one impact clock, even when the feed is a thumbnail. */
function camperDoorPose(held: boolean, intact: boolean, hitAge: number, turnAge: number): DoorPose | null {
  if (turnAge >= 0) return turnAge < 1.55 ? 'inside' : turnAge < 4 ? 'empty' : null;
  if (!held) return null;
  const contact = hitAge >= 0 && hitAge < .54;
  if (intact) return contact ? 'bracing' : 'holding';
  return contact ? 'stepping' : 'watching';
}

export class CamperDoorFeed {
  private readonly painting = new Image();
  private readonly broken = new Image();
  private readonly canvas = el('canvas');
  private readonly ctx = this.canvas.getContext('2d');
  private readonly monitor = el('figure', { class: 'camper-door' }, [
    this.canvas, el('figcaption', { text: line('INT. · PORTE ARRIÈRE', 'INT. · BACK DOOR') }),
  ]);
  private readonly descriptions: Record<DoorPose, string> = {
    holding: line('La polaire rouille du Campeur est coincée entre son épaule et la porte.', 'The camper’s rust fleece is pressed between his shoulder and the door.'),
    bracing: line('Sous la poussée, le Campeur replante sa botte contre les lattes.', 'Under the shove, the camper plants his boot against the floorboards.'),
    watching: line('Le battant est tombé. Le Campeur surveille le passage, la main sur le montant brisé.', 'The door is gone. The camper watches the opening with one hand on the splintered jamb.'),
    stepping: line('Il écarte sa botte du passage quand une silhouette franchit le seuil.', 'He draws his boot back as a figure passes the open sill.'),
    inside: line('Le Campeur frappe la porte de l’intérieur.', 'The camper strikes the door from inside.'),
    empty: line('Le couloir est vide. Personne ne retient plus la porte.', 'The hall is empty. No one is holding the door now.'),
  };
  private lastFrame = '';
  private previous: DoorPose | null = null;
  private changedAt = 0;

  constructor() {
    this.painting.src = doorUrl;
    this.broken.src = sillUrl;
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    this.monitor.setAttribute('role', 'img');
  }

  update(parent: HTMLElement, time: number, held: boolean, intact: boolean, hitAge: number, turnAge: number) {
    const pose = camperDoorPose(held, intact, hitAge, turnAge);
    if (!pose) {
      this.monitor.remove();
      return;
    }
    if (this.monitor.parentElement !== parent) parent.append(this.monitor);
    const door = intact ? 'boarded' : 'broken';
    if (this.monitor.dataset.pose !== pose || this.monitor.dataset.door !== door) {
      this.previous = this.monitor.dataset.door === door ? (this.monitor.dataset.pose as DoorPose | undefined) ?? null : null;
      this.changedAt = time;
      this.monitor.dataset.pose = pose;
      this.monitor.dataset.door = door;
      const description = !intact && pose === 'inside'
        ? line('Depuis le couloir, le Campeur cogne le montant brisé.', 'From inside the hall, the camper strikes the splintered jamb.')
        : this.descriptions[pose];
      this.monitor.setAttribute('aria-label', description);
    }
    const art = intact ? this.painting : this.broken;
    if (!this.ctx || !art.complete || !art.naturalWidth) return;
    const age = pose === 'inside' ? turnAge : pose === 'bracing' || pose === 'stepping' ? hitAge : Infinity;
    const still = calmMotion();
    const impact = age < IMPACT_SECONDS && !still ? Math.floor(age * 30) : -1;
    const mix = this.previous && !still ? Math.min(1, Math.round((time - this.changedAt) * 30) / (pose === 'empty' ? 6 : 3)) : 1;
    const frame = door + pose + impact + '/' + mix;
    if (frame === this.lastFrame) return;
    this.lastFrame = frame;
    if (this.previous && mix < 1) this.draw(art, this.ctx, this.previous, intact, -1);
    this.ctx.globalAlpha = mix;
    this.draw(art, this.ctx, pose, intact, impact);
    this.ctx.globalAlpha = 1;
  }

  private draw(art: HTMLImageElement, ctx: CanvasRenderingContext2D, pose: DoorPose, intact: boolean, impact: number) {
    const col = CEL[pose] % 2, row = Math.floor(CEL[pose] / 2);
    const width = art.naturalWidth / 2, height = art.naturalHeight / 2;
    ctx.drawImage(art, col * width + 4, row * height + 3, width - 8, height - 6, 0, 0, WIDTH, HEIGHT);
    if (impact < 0) return;
    const age = impact / 30;
    const fade = 1 - age / IMPACT_SECONDS;
    if (intact) {
      // The boards yield at the bolt. The jamb, the Camper and the far wall stay registered.
      const kick = Math.round(Math.cos(age * 36) * fade ** 2 * (pose === 'inside' ? -5 : 4));
      if (kick) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(326, 46);
        ctx.lineTo(396, 31);
        ctx.lineTo(397, 264);
        ctx.lineTo(320, 260);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(art, col * width + 4, row * height + 3, width - 8, height - 6, kick, 0, WIDTH, HEIGHT);
        ctx.restore();
      }
      // The slit of outdoor light tightens and opens again as the plank settles.
      ctx.fillStyle = `rgba(131, 171, 197, ${.55 * fade ** 2})`;
      ctx.beginPath();
      ctx.moveTo(285, 246);
      ctx.lineTo(391, 262);
      ctx.lineTo(391, 265 + 2 * fade);
      ctx.lineTo(302, 251);
      ctx.closePath();
      ctx.fill();
    }
    // On the broken feed the same impulse shows only in dust at the open sill.
    for (let i = 0; i < 7; i++) {
      const x = 324 + i * 10 + age * (i % 3 - 1) * 35;
      const y = 247 + i % 4 * 3 - age * (42 + i * 11) + 52 * age ** 2;
      ctx.fillStyle = `rgba(${intact ? '213, 168, 109' : '155, 175, 179'}, ${.53 * fade})`;
      ctx.fillRect(Math.round(x), Math.round(y), i % 2 ? 3 : 2, 2);
    }
  }
}
