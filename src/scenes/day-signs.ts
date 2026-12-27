import { signToday, type DaySign } from '../core/day-signs';
import type { GameState } from '../core/types';
import { audio, type Sfx } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';

type Words = [name: string, outside: string, note: string, sound: Sfx];

export function signWords(sign: DaySign): Words {
  switch (sign.id) {
    case 'shutters': return [L('Pas dans la boue', 'Muddy footsteps'), L('Les volets claquent les uns après les autres.', 'Shutters slam one by one.'),
      L('Les voisins se sont enfermés. Une rangée de pas s’arrête à ma haie.', 'The neighbours locked up. A line of footprints ends at my hedge.'), 'shutter_close'];
    case 'mower': return [L('Herbe coupée', 'Grass clippings'), L('La tondeuse cale. Le moteur repart tout près.', 'The mower stalls and starts again close by.'),
      L('Un sillon tout frais. Cette fois, la lame a mordu la terre.', 'A fresh furrow. This time the blade bit into the ground.'), 'hedge_leaves'];
    case 'birds': return [L('Plumes au sol', 'Scattered feathers'), L('Une volée noire passe au-dessus du village.', 'A black flock crosses the village.'),
      L('Les oiseaux ont tous décollé du même côté. Les branches cassent encore.', 'The birds all took off from the same side. Branches are still snapping.'), 'hedge_twig'];
    case 'tyres': return [L('Ornières fraîches', 'Fresh ruts'), L('La dépanneuse descend la rue.', 'The tow truck rumbles down the street.'),
      L('Deux roues jumelées. Gérard a quitté son atelier à quatorze heures.', 'Twin tyre marks. Gérard left his workshop at two.'), 'wagon_gravel'];
    case 'crowd': return [L('Terre piétinée', 'Trampled earth'), L('Le sol tremble sous mes pieds.', 'The ground trembles under my feet.'),
      L('Je ne distingue plus les empreintes. On dirait une route là où poussait l’herbe.', 'I can’t tell the prints apart. Where the grass was, there’s a road.'), 'step_gravel'];
    case 'moon': return [L('Traces sous la lune', 'Tracks in the moonlight'), L('La pleine lune se lève. Un hurlement lui répond.', 'The full moon rises. A howl answers.'),
      L('La lune éclaire les marques de griffes. Plus loin, des semelles au pas.', 'Moonlight picks out the claw marks. Beyond them, boot prints in step.'), 'wolf_howl'];
    case 'bridge': return [L('Fanion du convoi', 'Convoy pennant'), L('Les moteurs s’éloignent du pont.', 'Engines fade beyond the bridge.'),
      L('Un fanion du convoi est resté dans les ronces. Les moteurs ont laissé place au haut-parleur de la mairie.', 'A convoy pennant caught in the brambles. The engines gave way to the town hall loudspeaker.'), 'radio_squelch'];
  }
}

/** A search can carry Hugo across the hour. The sound and its caption never
 * steal input or interrupt a puzzle. The evidence itself waits in the yard. */
export function passingSound(state: GameState, before: GameState | undefined) {
  const sign = signToday(state);
  if (!before || !sign || signToday(before) || state.encounter || state.flags['yard.sign.' + sign.id]) return;
  const [, caption,, sound] = signWords(sign);
  audio.play(sound, .23);
  const label = el('div', { class: 'passing-sound', text: caption });
  label.setAttribute('role', 'status');
  label.addEventListener('animationend', () => label.remove(), { once: true });
  return label;
}
