const TAU = Math.PI * 2;
/** One lay at the centre and six on a ring. */
const LAYS = 7;

/**
 * Softens a small picture in place, once, without a blur filter: the game uses none, and a canvas
 * does not have one in every browser, where the picture would silently stay sharp.
 * The picture is laid over itself on a ring, then the result over itself on the same ring turned
 * a twelfth: each pass spreads it by 6/7 · r² / 2, so the two together come to a Gaussian of `sigma`.
 */
export function soften(canvas: HTMLCanvasElement, sigma: number): void {
  const ctx = canvas.getContext('2d');
  const pass = document.createElement('canvas');
  pass.width = canvas.width;
  pass.height = canvas.height;
  const between = pass.getContext('2d');
  if (!ctx || !between) return;
  const radius = sigma * Math.sqrt(LAYS / (LAYS - 1));
  const lay = (to: CanvasRenderingContext2D, from: HTMLCanvasElement, turn: number): void => {
    to.save();
    to.setTransform(1, 0, 0, 1, 0, 0);
    to.clearRect(0, 0, canvas.width, canvas.height);
    to.globalCompositeOperation = 'lighter';
    // A hair over a seventh: seven lays of a solid pixel must add up to solid, whatever each one rounds to.
    to.globalAlpha = 1 / LAYS + .004;
    to.drawImage(from, 0, 0);
    for (let i = 0; i < LAYS - 1; i++) {
      const angle = turn + i * TAU / (LAYS - 1);
      to.drawImage(from, radius * Math.cos(angle), radius * Math.sin(angle));
    }
    to.restore();
  };
  lay(between, canvas, 0);
  lay(ctx, pass, TAU / 12);
}
