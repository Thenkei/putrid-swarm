import { calmMotion } from './motion';

/** As long as the messages take to come and go (styles.css, `#toast`, `#subtitle`), in seconds. */
const FADE = .24;
/** A shift no longer than this, in pixels of the stage, is followed: a line more in a story, a row of buttons under it. */
const STEP = 60;

/** Where the screen has some words, in what size, and the box they fill (`x` is their middle where they are centred). */
interface Place {
  readonly words: string; readonly within: Element | null; readonly font: string;
  /** To the fraction: words that just fill their line would break into two for want of it. */
  readonly width: string;
  readonly x: number; readonly y: number; readonly h: number;
}

const near = (a: number, b: number): boolean => Math.abs(a - b) < 2;

/**
 * A note, or what Hugo says, stands where each screen has room for it, and that room can change while it is up: a search
 * opens, the wheel comes under it, the wagon leaves the yard for the road. It is not thrown across the picture then: it
 * goes where it was being read, and comes back where there is room for it. Over a few pixels it slides there.
 */
export class SteadyMessage {
  private held: Place | null = null;
  /** When it began to go from there. */
  private leftAt: number | null = null;
  private lastUp = -Infinity;

  constructor(private readonly node: HTMLElement, private readonly isUp: () => boolean) {}

  /** With every picture, once the screen is laid out and before the browser paints it (`now` in seconds). */
  keep(now: number): void {
    const { node } = this;
    if (this.isUp()) this.lastUp = now;
    // Out of its time, it is still seen going for a moment.
    if (now - this.lastUp > FADE || !node.offsetParent) {
      this.free();
      return;
    }
    if (this.held && this.leftAt !== null) {
      if (now - this.leftAt < FADE && this.held.words === node.textContent) return this.stay(this.held);
      this.free();
    }
    const asked = this.place(), held = this.held;
    if (!held || calmMotion() || held.words !== asked.words || held.within !== asked.within
      || (near(held.x, asked.x) && near(held.y, asked.y) && near(held.h, asked.h))) {
      this.held = asked;
      return;
    }
    const x = held.x - asked.x, y = held.y - asked.y;
    if (held.font === asked.font && near(held.h, asked.h) && Math.hypot(x, y) <= STEP) {
      // Still read on its way. A page that carries it along with its picture does it after this, and leads.
      node.animate([{ translate: `${x}px ${y}px` }, { translate: '0px 0px' }], { duration: FADE * 1000, easing: 'ease-out' });
      this.held = asked;
      return;
    }
    this.leftAt = now;
    node.classList.add('moves');
    // Its words are neither resized nor broken into other lines while they go.
    Object.assign(node.style, { font: held.font, width: held.width, maxWidth: 'none' });
    this.stay(held);
  }

  private place(): Place {
    const { node } = this, { font, width } = getComputedStyle(node);
    return {
      words: node.textContent ?? '', within: node.offsetParent, font, width, x: node.offsetLeft, y: node.offsetTop, h: node.offsetHeight,
    };
  }

  /** Wherever the screen would have it by now, it is seen where it was. */
  private stay({ x, y }: Place): void {
    this.node.style.translate = `${x - this.node.offsetLeft}px ${y - this.node.offsetTop}px`;
  }

  private free(): void {
    this.held = null;
    if (this.leftAt === null) return;
    this.leftAt = null;
    this.node.classList.remove('moves');
    Object.assign(this.node.style, { font: '', width: '', maxWidth: '', translate: '' });
  }
}
