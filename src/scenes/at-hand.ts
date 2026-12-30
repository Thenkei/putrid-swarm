// What a press brings up is there with it. The papers, the rooms and the hands they are written in used to be fetched by
// the press itself: a letter came up as a bare rectangle in the wrong hand, then changed under the reader's eyes. They
// are fetched ahead instead, as the sounds are, a few at a time, once nothing holds the game back any more.

/** The pictures the scenes open on, less the drawings that others are cut from (tools/): the game never shows those. */
const PICTURES = import.meta.glob<string>([
  '../assets/*.webp',
  '!../assets/{chief-hedge-turn,crossbow-arms,crossbow-arms-one,epic-vhs,find-sleeve}.webp',
], { eager: true, import: 'default', query: '?url' });

/** The village's hands: on its papers (seal-rack.css, mechanic-invoice.css), and in the notebook (field-notebook.css). */
const HANDS = ['400 24px Kalam', '400 24px "La Belle Aurore"'];

/** Pictures asked for side by side: the sounds and the yard are still arriving. */
const AT_ONCE = 3;

/** Kept as long as the game runs: a browser lets go of a picture that nothing refers to. */
const kept: HTMLImageElement[] = [];

/** One that fails is only missing here: the scene that shows it asks for it again. */
const fetchPicture = (url: string): Promise<void> => new Promise(done => {
  const picture = new Image();
  picture.fetchPriority = 'low';
  picture.onload = picture.onerror = () => done();
  picture.src = url;
  kept.push(picture);
});

let asked = false;
export async function bringToHand(): Promise<void> {
  if (asked) return;
  asked = true;
  // The writing first: it is small, and every paper needs it.
  await Promise.allSettled(HANDS.map(hand => document.fonts.load(hand)));
  const queue = Object.values(PICTURES);
  let next = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let url = queue[next++]; url !== undefined; url = queue[next++]) await fetchPicture(url);
  }));
}
