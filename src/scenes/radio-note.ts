import { RADIO, type RadioChapter } from '../core/radio';
import type { ShedChapter } from '../core/types';
import { line as L } from '../engine/i18n';

/** What Hugo knows first-hand, even if he hung up before hearing the reply. */
export function radioNote({ answer, ending, paid }: Pick<RadioChapter, 'answer' | 'ending' | 'paid'>, shed: ShedChapter): string | null {
  switch (answer) {
    case 'address': return L('J’ai dit « chemin du lavoir » sur un canal ouvert. Combien de crayons se sont mis à écrire ?',
      'I said “wash-house lane” on an open channel. How many pencils started moving?');
    case 'landmark': return L('« Là où on s’est vus la première fois. » J’aurais jamais cru me servir d’une engueulade comme adresse.',
      '“Where we first met.” Never thought I’d use an argument as an address.');
    case 'keep': return L('J’ai dit à la Brocanteuse de garder le lot. Pour moi, on est quittes. Pour elle, j’en sais rien.',
      'Told the dealer to keep it. As far as I’m concerned we’re even. Not sure she’d agree.');
    case 'shelter': return L('Le Campeur tiendra l’arrière. D’habitude, quand j’entends quelqu’un à cette porte, je décroche le fusil.',
      'The camper will hold the back door. Usually when I hear someone there, I take the shotgun off its hook.');
    case 'shed': return shed === 'chained'
      ? L('Le Campeur m’a demandé si le boulanger dormait, lui aussi. J’ai pas su lui répondre.',
        'The camper asked if the baker slept too. I didn’t know what to tell him.')
      : L('J’ai offert au Campeur une nuit à l’abri. J’ai ajouté « fermée à clé ». Je garde la clé sur moi.',
        'Offered the camper a roof for the night. Added “locked in”. I’m keeping the key on me.');
    case 'no': return L('J’ai dit non au Campeur. Pourvu que quelqu’un d’autre lui dise oui.',
      'I turned the camper away. I hope somebody else says yes.');
    case 'lie': return L('Le sous-sol du poste de police. C’est le premier endroit qui m’est venu. J’espère que personne ne s’y cache.',
      'The police station basement. First place that came to mind. I hope nobody’s hiding there.');
    case 'planks': return (paid.wood ?? 0) < RADIO.planks
      ? L('« Deux planches au carrefour. » J’aurais dû les compter avant de promettre.',
        '“Two planks at the crossroads.” Should’ve counted them before I promised.')
      : L('Deux planches au carrefour. En rentrant, j’ai vu où j’aurais pu les mettre.',
        'Two planks at the crossroads. Got home and saw just where I could’ve used them.');
    case 'battery': return paid.battery
      ? L('Une batterie au portail. Ce soir, si j’entends un moteur, j’espère qu’il s’éloignera.',
        'A battery at the gate. If I hear an engine tonight, I hope it’s driving away.')
      : L('J’ai promis une batterie pour midi. J’ai fouillé deux fois le même tiroir vide.',
        'Promised a battery by noon. Searched the same empty drawer twice.');
    case 'refuse': return L('« Pas de batterie. » J’ai parlé assez fort pour ceux qui seraient derrière lui.',
      '“No battery.” I said it loud enough for anyone behind him to hear.');
    case 'invite': return L('Je lui ai dit de venir seul. C’est idiot. Je reconnais sa voix, pas ses pas.',
      'Told him to come alone. Stupid. I know his voice. I don’t know his footsteps.');
    case 'stay': return L('J’ai dit « je reste ». Ça faisait sept ans que j’avais pas dit ça à voix haute.',
      'I said, “I’ll stay.” First time in seven years I’ve said it out loud.');
    case 'info': return L('« Dites-moi juste par où. » J’ai dit « juste ». Comme si c’était lui qui me faisait perdre mon temps.',
      '“Just tell me which way.” I said “just”. As if he was wasting my time.');
    case 'many': return L('« On est nombreux, ici. » À force de le répéter dans ma tête, j’ai failli y croire.',
      '“There are lots of us here.” I kept saying it in my head. Almost believed it.');
    case null:
      if (ending === 'silence') return L('Quand j’ai dit « Je suis là », il n’y avait plus personne.',
        'By the time I said “I’m here”, nobody was there.');
      if (ending === 'off') return L('J’ai coupé le poste. Tout de suite, la maison a recommencé à faire du bruit.',
        'I switched the set off. Straight away the house started making noises again.');
      return null;
  }
}
