// The tours play the two boards that are handled piece by piece through what a player sees: the pile (the timber
// rack of the hardware shop, src/scenes/stack-board.ts) and the haul (its mesh rolls, src/scenes/haul-board.ts).

const click = locator => locator.click();

/** The piece to lift next: a marked one still in the pile, or whatever lies on it, from the top. Null once both are out. */
const nextTimber = page => page.evaluate(() => {
  let piece = document.querySelector('.stack-piece.marked:not(:disabled)');
  while (piece?.dataset.under) piece = document.querySelector(`.stack-piece[data-piece="${piece.dataset.under.split(' ')[0]}"]`);
  return piece?.dataset.piece ?? null;
});

/** Lifts one piece that has to go. Answers whether there was one. */
export async function liftTimber(page, press = click) {
  const piece = await nextTimber(page);
  if (piece === null) return false;
  await press(page.locator(`.stack-piece[data-piece="${piece}"]`));
  return true;
}

/** Brings both marked pieces out, moving nothing that could have stayed. */
export async function fillTimberOrder(page, press = click) {
  await page.locator('.board-stack').waitFor();
  while (await liftTimber(page, press));
}

/** Touches a marked piece still pinned, on its chalk, and brings the pile down. */
export async function dropTimber(page, press = click) {
  await press(page.locator('.stack-piece.marked:not([data-under=""]) .stack-chalk').first());
}

/** Where the haul stands, off its own gauge: null once the board is gone. */
export const readHaul = page => page.evaluate(() => {
  const strain = document.querySelector('.haul-strain'), limit = document.querySelector('.haul-limit');
  return strain && !document.querySelector('.scene-bench[data-impact], .solved') ? {
    strain: parseFloat(strain.style.width), slack: limit.hidden ? 100 : parseFloat(limit.style.left), biting: limit.classList.contains('biting'),
  } : null;
});

/**
 * Draws the haul in as an attentive player does: lets go before the mark, holds through a snag, rests right down.
 * `grip` and `release` are the gestures; stops when the board goes, or when `until` says so, with nothing held.
 */
export async function drawHaul(page, { grip, release, until = async () => false }) {
  let holding = false;
  for (const start = Date.now(); Date.now() - start < 60_000;) {
    const seen = await readHaul(page);
    if (!seen) return;
    if (!seen.biting && await until()) {
      if (holding) await release();
      return;
    }
    const wanted = holding ? seen.biting || seen.strain < Math.min(seen.slack - 9, 84) : seen.strain < 1;
    if (wanted !== holding) await (wanted ? grip() : release());
    holding = wanted;
    await page.waitForTimeout(16);
  }
  throw new Error('The haul never came home');
}
