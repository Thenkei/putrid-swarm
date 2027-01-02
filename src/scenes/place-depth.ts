import { drawSearch, hourOnTraces, roomDetails, roomLight, SEARCH_SECONDS, type SearchMotion } from './place-light';
import { isGarageVice } from '../core/garage-vice';
import type { LocationId, LocationProgress } from '../core/types';
import { STAGE_H, STAGE_W } from '../engine/app';
import { warmPictures } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { pointedAt } from '../engine/pointing';
import { closeSoftly } from '../engine/shade';
import { sunshine } from '../render/room-sun';
import { drawForeground, pinnedPaper } from './place-foreground';
import { propsInSun } from './props-in-sun';
import { warmSearched } from './searched';
import ribbonUrl from '../assets/stash-ribbon.webp';
import tornRibbonUrl from '../assets/stash-ribbon-torn.webp';
import './place-depth.css';

// Pin coordinates are shared by the paper and its hit target, in stage pixels.
interface Room {
  readonly pin: readonly [x: number, y: number, slope: number];
  readonly window: number;
}

const ROOMS: Record<LocationId, Room> = {
  shed: { pin: [633, 146, .07], window: 174 },
  garage: { pin: [829, 126, .12], window: 218 },
  hardware: { pin: [865, 322, .19], window: 771 },
  grocery: { pin: [344, 431, -.21], window: 942 },
  post: { pin: [188, 319, -.19], window: 748 },
  police: { pin: [526, 93, -.13], window: 238 },
  townhall: { pin: [1195, 194, .18], window: 227 },
};

function message(id: LocationId): [string, string, string] {
  switch (id) {
    case 'shed':
      return [
        L('Au dos du sachet de graines', 'On a seed packet'),
        L(
          'J’ai encore semé des rondelles à la place des radis. Les deux boîtes qui cliquettent, c’est pour l’établi.',
          'I planted washers instead of radishes again. The two tins that rattle belong on the workbench.',
        ),
        L('Le Tondeur', 'The Mower'),
      ];
    case 'garage':
      return [
        L('Ordre de réparation', 'Repair order'),
        L(
          'Hugo, le pont redescend tout seul. Hier il m’a pris la manche. Les caisses peuvent attendre.',
          'Hugo, the lift drops on its own. Yesterday it caught my sleeve. The crates can wait.',
        ),
        'Gérard',
      ];
    case 'hardware':
      return [
        L('Retour de marchandise', 'Returned goods'),
        L(
          'Ce couvercle, on le disait sans danger. Je te laisse ouvrir le bac à ressorts avec mon pouce.',
          'They promised that lid was safe. You can have a go at the spring bin with my thumb.',
        ),
        L('Le quincaillier', 'The ironmonger'),
      ];
    case 'grocery':
      return [
        L('Sur un ticket de caisse', 'On a receipt'),
        L(
          'J’ai fait tomber une pile de paniers. Il a traversé tout le rayon pour aller voir. J’ai eu le temps de sortir.',
          'I knocked over a stack of shopping baskets. He crossed the whole aisle to investigate. Gave me time to get out.',
        ),
        L('Une cliente', 'A customer'),
      ];
    case 'post':
      return [
        L('Tournée B', 'Route B'),
        L(
          'Arrêt 12. Il a repeint sa boîte aux lettres et recouvert son nom avec. Heureusement qu’on a gardé le Minitel.',
          'Stop 12. He painted over his own name on the mailbox. Good thing we kept the Minitel.',
        ),
        L('La Factrice', 'The postwoman'),
      ];
    case 'police':
      return [
        L('Cahier de garde', 'Duty log'),
        L(
          'Le chef a laissé le tampon tourner toute la nuit. Entre deux claquements, j’ai entendu des piles rouler dedans.',
          'The chief left that stamp running all night. Between thumps I heard batteries rolling around inside.',
        ),
        L('Brigade de nuit', 'Night shift'),
      ];
    case 'townhall':
      return [
        L('Après le dépouillement', 'After the count'),
        L(
          'Ne jetez pas tous les cartons de tracts. Deux sont si lourds qu’on s’y est mis à trois pour les glisser sous l’estrade.',
          'Don’t throw out all the leaflet boxes. Two were so heavy it took three of us to slide them under the stage.',
        ),
        L('Le secrétariat', 'The clerk'),
      ];
  }
}

function read(id: LocationId) {
  const [head, body, signature] = message(id);
  const close = el('button', { class: 'btn', text: L('Reposer', 'Put back'), onClick: () => closeSoftly(dialog) });
  const dialog = el('dialog', { class: 'place-letter' }, [
    el('h2', { text: head }),
    el('p', { text: body }),
    el('em', { text: signature }),
    close,
  ]);
  dialog.setAttribute('aria-label', head);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) closeSoftly(dialog);
  });
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
  audio.play('letter_fold');
  return dialog;
}

export class PlaceDepth {
  private time = 0;
  private details: HTMLCanvasElement | undefined;
  private readonly scuffs = new Set<number>();
  private motion: SearchMotion | undefined;
  private searched?: readonly number[];
  private readonly room: Room;
  private readonly paper: ReturnType<typeof pinnedPaper>;
  private readonly note: HTMLButtonElement;
  private slipPaper?: ReturnType<typeof pinnedPaper>;
  private slip: { button: HTMLButtonElement; x: number; y: number } | null = null;
  private dialog: HTMLDialogElement | undefined;
  private hud: HTMLElement | undefined;

  constructor(private readonly id: LocationId) {
    this.room = ROOMS[id];
    const [x, y, slope] = this.room.pin;
    this.paper = pinnedPaper(slope, this.room.window < x, id === 'grocery');
    this.note = el('button', {
      class: 'pinned-scrap',
      style: { left: x + 'px', top: y + 'px' },
      onClick: () => {
        this.settle();
        if (!this.reading) this.dialog = read(this.id);
      },
    });
    this.note.setAttribute('aria-label', L('Lire le petit mot', 'Read the note'));
    // On a slow line the place shows before the pictures of what its searches left: it is painted again once they are in.
    void warmSearched(id).then(() => { this.details = undefined; });
    // A ribbon is on the thing as soon as it is hidden (stash.css).
    void warmPictures([ribbonUrl, tornRibbonUrl]);
  }

  get reading() {
    return this.dialog?.open ?? false;
  }
  close() {
    this.dialog?.close();
  }
  attach(hud: HTMLElement) {
    this.hud = hud;
    hud.append(this.note);
    this.slip = null;
    for (const button of hud.querySelectorAll<HTMLButtonElement>('.spot.covered, .has-receipt, .vice-leftovers')) {
      // The centre of the fitted workbench is Hugo's back. Pin his ribbon or the
      // note from the mechanic to the cupboard on the right, below the petrol can.
      const vice = isGarageVice(this.id, Number(button.dataset.spot));
      const x = vice ? 494 : parseFloat(button.style.left);
      const y = vice ? 236 : parseFloat(button.style.top);
      const tied = button.classList.contains('covered');
      const receipt = button.classList.contains('has-receipt');
      if (tied) {
        const ribbon = button.classList.contains('looted') ? 'torn' : 'tied';
        hud.append(el('span', { class: 'stash-tie', style: { left: x + 'px', top: y + 'px' },
          data: { ribbon, ...(receipt && { receipt: 'true' }) } }));
      }
      if (receipt || button.classList.contains('vice-leftovers')) {
        this.slipPaper ??= pinnedPaper(-.18, true, receipt);
        this.slip = { button, x: x + (tied ? 19 : 0), y };
      }
    }
  }

  update(dt: number, still: boolean) {
    if (!still) this.time += dt;
    if (this.motion) {
      this.motion.age += dt;
      if (still || this.motion.age >= SEARCH_SECONDS) this.settle();
    }
  }

  settle() {
    if (!this.motion) return;
    this.motion = undefined;
    this.details = undefined;
  }

  disturb(index: number) {
    this.scuffs.add(index);
    this.details = undefined;
  }

  collect(index: number) {
    this.scuffs.delete(index);
    this.details = undefined;
    this.motion = { index, age: 0 };
  }

  surfaces(ctx: CanvasRenderingContext2D, day: number, progress: LocationProgress) {
    if (!this.details || this.searched !== progress.searched) {
      this.details = roomDetails(this.id, day, progress, this.scuffs, this.motion?.index);
      this.searched = progress.searched;
    }
    ctx.drawImage(this.details, 0, 0);
    if (this.motion) drawSearch(ctx, this.id, day, this.motion);
    else hourOnTraces(ctx, this.id, day, progress);
  }

  fixtures(ctx: CanvasRenderingContext2D) {
    const [x, y] = this.room.pin;
    ctx.save();
    if (pointedAt(this.note)) {
      ctx.shadowColor = '#ffd57b';
      ctx.shadowBlur = 9;
    }
    this.paper(ctx, x, y);
    ctx.restore();
    if (this.slip && this.slipPaper) {
      ctx.save();
      if (pointedAt(this.slip.button)) {
        ctx.shadowColor = '#ffd57b';
        ctx.shadowBlur = 9;
      }
      this.slipPaper(ctx, this.slip.x, this.slip.y);
      ctx.restore();
    }
  }

  foreground(ctx: CanvasRenderingContext2D, dusk: number, still: boolean) {
    ctx.save();
    const t = still ? 0 : this.time;
    const source = this.room.window;
    roomLight(ctx, this.id, source, dusk, t);
    ctx.globalCompositeOperation = 'screen';
    const sun = ctx.createLinearGradient(source, 0, source + 140, 540);
    sun.addColorStop(0, '#ffe4a34a');
    sun.addColorStop(1, '#ffaa4400');
    ctx.fillStyle = sun;
    const through = sunshine(t);
    ctx.globalAlpha = (1 - dusk * 0.85) * through;
    for (const [a, b] of [
      [-90, -74],
      [-66, 0],
      [12, 45],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(source + a, 0);
      ctx.lineTo(source + b, 0);
      ctx.lineTo(source + b * 1.8 + 325, 680);
      ctx.lineTo(source + a * 1.8 + 325, 680);
      ctx.fill();
    }
    // Concentrate airborne dust in the three shafts. Leave the shelves still.
    if (!still) {
      for (let i = 0; i < 54; i++) {
        const y = 62 + ((i * 197) % 512) + Math.cos(i + t * .38) * 21;
        const x = source + y * .48 + [-81, -32, 27][i % 3]! * (1 + y / 850);
        ctx.globalAlpha = (.54 + .34 * Math.sin(i + t * .9)) * (1 - dusk * .91) * through;
        ctx.fillStyle = '#fff2bf';
        ctx.beginPath();
        ctx.arc(x + Math.sin(i * 5 + t * .47) * 13, y, .64 + i % 4 * .42, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 34; i++) {
        const k = i * 7.31;
        ctx.globalAlpha = (0.33 + 0.23 * Math.sin(k + t)) * (1 - dusk * 0.7);
        ctx.fillStyle = '#ffeac2';
        ctx.beginPath();
        ctx.arc(
          ((i * 371) % STAGE_W) + Math.sin(k + t * 0.6) * (8 + (i % 4) * 4),
          ((i * 239) % STAGE_H) + Math.cos(k + t * 0.34) * 17,
          0.7 + (i % 4) * 0.42,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
    ctx.restore();
    drawForeground(ctx, this.id, t, dusk);
    if (this.hud) propsInSun(this.hud, dusk);
  }
}
