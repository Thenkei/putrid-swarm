/** Times a hand goes back on its own way before what it holds has been shaken: over and back, twice. */
const TURNS = 3;

/** One direction of the hand's way, and how often it has turned round along it. */
class Swing {
  turns = 0;
  private way: -1 | 0 | 1 = 0;
  /** How far it has been either way since it last turned round. */
  private low = 0;
  private high = 0;

  follow(at: number, stroke: number): void {
    this.low = Math.min(this.low, at);
    this.high = Math.max(this.high, at);
    if (this.way <= 0 && at - this.low >= stroke) this.turn(1, at);
    else if (this.way >= 0 && this.high - at >= stroke) this.turn(-1, at);
  }

  private turn(way: -1 | 1, at: number): void {
    if (this.way !== 0) this.turns++;
    this.way = way;
    this.low = this.high = at;
  }
}

/**
 * Tells a thing being shaken from one being carried. Lifted, taken over to the bag and brought back after all, it has
 * turned back twice: only the third time is a shake. Side to side and up and down both count, each for itself.
 */
export class Shake {
  private readonly across = new Swing();
  private readonly along = new Swing();

  /** `stroke` is how far the hand has to go for it to be more than a tremble. */
  constructor(private readonly stroke: number) {}

  /** Where the hand is, counted from where it took hold. True from the moment that makes it a shake. */
  move(x: number, y: number): boolean {
    this.across.follow(x, this.stroke);
    this.along.follow(y, this.stroke);
    return this.across.turns >= TURNS || this.along.turns >= TURNS;
  }
}
