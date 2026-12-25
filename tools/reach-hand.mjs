// The tours play a reach (src/scenes/reach-board.ts) as someone who already knows its beat: in on the long pause, back
// as soon as the hand has closed on something. That it can be learnt by ear is for tests/reach.test.ts to show.

import { PUZZLE_CURVE, puzzleLevel } from '../src/core/difficulty.ts';
import { searchAttemptKey } from '../src/core/game.ts';
import { Reach, REACH } from '../src/core/reach.ts';
import { spotRng } from '../src/core/scavenge.ts';
import { scavengeFr } from '../src/i18n/scavenge-fr.ts';

/** Which blow since the board opened comes before the long pause, and how many there are to a round. */
async function beatOf(page) {
  const [state, look] = await page.evaluate(() => [JSON.parse(localStorage.getItem('putrid-swarm.save.v1')), document.querySelector('.reach-scene').getAttribute('class')]);
  const [key] = Object.entries(scavengeFr.spots[state.where]).find(([, puzzle]) => puzzle.kind === 'reach' && look.includes(`reach-${puzzle.trap}`));
  const shape = PUZZLE_CURVE[puzzleLevel(state)].reach;
  const reach = new Reach(spotRng(state.seed, state.where, key, state.paidSearch?.attempt ?? searchAttemptKey(state)), shape);
  for (let blow = 1;;) {
    const events = reach.update(1 / 60);
    if (events.includes('blow')) blow++;
    if (events.includes('lift') && reach.untilBlow > REACH.short[1]) return { blow, round: shape.blows };
  }
}

/**
 * One trip under, and back out with whatever the hand closed on. Played inside the page, frame by frame: a busy
 * machine can keep a real key press waiting longer than the pause leaves to spare (getCaught holds a real one).
 */
export async function bringOne(page) {
  await page.locator('.hold-button').waitFor();
  await page.evaluate(({ blow, round }) => new Promise(done => {
    const hold = document.querySelector('.hold-button'), scene = document.querySelector('.reach-scene');
    const track = document.querySelector('.reach-beat .scene-track'), heard = track.dataset.blows;
    const key = type => hold.dispatchEvent(new KeyboardEvent(type, { key: ' ', bubbles: true, cancelable: true }));
    // Never on a blow already gone by, whose pause may be nearly over.
    const pauseComes = () => track.dataset.blows !== heard && track.dataset.blows >= blow && (track.dataset.blows - blow) % round === 0;
    const steps = [
      [pauseComes, () => key('keydown')],
      [() => scene.dataset.hand === 'laden', () => key('keyup')],
      [() => scene.dataset.hand !== 'laden' || !scene.isConnected, done],
    ];
    const play = () => {
      const [ready, act] = steps[0];
      if (ready()) {
        steps.shift();
        act();
      }
      if (steps.length) requestAnimationFrame(play);
    };
    play();
  }), await beatOf(page));
}

/** Both things, one after the other: that solves it. */
export async function bringBoth(page) {
  await bringOne(page);
  await bringOne(page);
}

/** Goes in and stays there until it comes down. */
export async function getCaught(page) {
  await page.locator('.hold-button').focus();
  await page.keyboard.down('Space');
  await page.locator('.search-review').waitFor();
  await page.keyboard.up('Space');
}
