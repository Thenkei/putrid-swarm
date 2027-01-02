import { acquaintance, greetingOf, splitLot, stanceOf, units, type Resolution } from '../core/encounters';
import { RESOURCE_IDS, type Dispute, type Encounter, type GameState, type GroupId, type RivalId } from '../core/types';
import { assetUrl } from '../engine/assets';
import { el } from '../engine/dom';
import type { VoiceId } from '../engine/voice';
import type { Strings } from '../i18n/fr';
import type { Pivot } from '../render/cutout';
import { Portrait, warmPortraits, type Act, type Acts, type PictureName } from '../render/portraits';
import guardedCamperUrl from '../assets/camper-guarded.webp';
import plasterUrl from '../assets/dealer-plaster.webp';
import tagUrl from '../assets/dealer-tag.webp';
import washerUrl from '../assets/tin-washer.webp';

// ───────────────────────────── What they do ─────────────────────────────

// Each sentence a card can tell has its act, under the same name as in the texts: what it says of them is done once, and
// then they wait for an answer. The player reads them as much as the words, so an act never tells more than its sentence.

type Texts = Strings['encounter'];
type ActsFor<Lines, One> = { readonly [Line in keyof Lines]: Lines[Line] extends string ? One : ActsFor<Lines[Line], One> };

export const RIVALS: { readonly [Who in RivalId]: ActsFor<Omit<Texts['rival'][Who], 'name'>, Act> & { readonly receipt?: Act } } = {
  dealer: {
    greeting: {
      first: { beats: [[0, { look: 'chin', mood: 'wry', shake: 3 }], [1.7, { look: 'painted', mood: 'plain', nod: 4 }]] },
      again: { beats: [[0, { look: 'over', mood: 'wide' }], [.9, { mood: 'smile', nod: 2.5 }], [2.2, { look: 'painted', mood: 'glad' }]] },
      owes: { beats: [[0, { mood: 'glad', nod: 4 }], [1, { look: 'lot' }], [2, { look: 'painted', mood: 'smile', nod: 3 }]] },
      threat: { beats: [[0, { look: 'glare', mood: 'cross' }], [1.3, { look: 'lot' }], [2.2, { look: 'glare', nod: 2 }]] },
      fight: { beats: [[0, { look: 'glare', mood: 'cross' }], [1.5, { look: 'lot' }], [2.3, { look: 'glare', nod: 3 }]] },
    },
    cue: {
      firm: { beats: [[0, { look: 'chin' }], [.7, { lids: 1 }], [1.05, { lids: 0 }], [1.6, { look: 'painted' }]], every: 9 },
      nervous: { beats: [[0, { look: 'lot', nod: 1.5 }], [.5, { nod: 1.5 }], [1, { look: 'away', mood: 'sorry' }], [1.9, { look: 'lot', nod: 1.5 }]], glances: ['away', 'lot'], every: 3, turns: 1 },
    },
    receipt: { beats: [[0, { look: 'painted', mood: 'wide', nod: 2 }], [1.1, { look: 'aside', mood: 'wry' }], [2.1, { look: 'painted', mood: 'smile', shake: 1 }]] },
    refused: { beats: [[0, { look: 'chin', mood: 'wide' }], [1.1, { look: 'glare', mood: 'cross' }], [1.9, { look: 'lot', takes: .3 }], [2.6, { look: 'glare', nod: 3 }]], glances: [] },
    stance: {
      guard: { beats: [[0, { look: 'lot', mood: 'cross' }], [.35, { body: { goY: 15, near: -.035, lean: -.015 }, takes: .45 }], [1, { look: 'chin' }]], glances: [] },
      rush: { beats: [[0, { look: 'glare', mood: 'cross', body: { goX: -9, near: -.02, lean: -.04 }, takes: .2 }], [.26, { body: { goX: 20, goY: 14, near: .125, lean: .06 }, takes: .32 }]], glances: [] },
      falter: { beats: [[0, { look: 'left', mood: 'sorry', lids: 1, body: { goX: -4, goY: 8 } }], [.9, { look: 'right', body: { goX: 5, goY: 10, lean: .015 }, takes: .55 }], [1.9, { look: 'left', body: { goX: -4, goY: 8 }, takes: .55 }]], glances: ['right', 'left'], every: 2.2, turns: 1 },
    },
    result: {
      shared: { beats: [[0, { look: 'lot', mood: 'glad', nod: 2 }], [.7, { look: 'painted', nod: 2 }], [1.5, { mood: 'smile' }], [2.3, { look: 'lot', mood: 'plain', nod: 1.6 }], [2.75, { nod: 1.6 }], [3.2, { nod: 1.6 }], [3.9, { look: 'painted', mood: 'glad' }]] },
      traded: { beats: [[0, { look: 'painted', mood: 'smile', nod: 5 }], [1.1, { mood: 'wry', shake: 1.5 }], [2.2, { mood: 'glad' }]] },
      favor: { beats: [[0, { mood: 'smile', nod: 4 }], [1.1, { look: 'lot', body: { goX: 12, goY: 16, lean: .06 }, takes: .6 }], [2.4, { look: 'painted', body: {}, takes: .6, mood: 'glad' }]] },
      game_won: { beats: [[0, { look: 'chin', mood: 'glad', nod: 4 }], [1, { look: 'lot', body: { goX: 5, lean: -.045 }, takes: .25 }], [1.5, { body: {} }], [2, { look: 'painted' }]] },
      game_tied: { beats: [[0, { mood: 'glad', nod: 3 }], [.9, { look: 'over', mood: 'firm', shake: 2 }], [2.2, { look: 'painted', mood: 'plain' }]] },
      game_lost: { beats: [[0, { look: 'chin', mood: 'joy' }], [1.2, { nod: 3, mood: 'smile' }], [2, { look: 'lot', body: { goX: 11, goY: 14, lean: .055 }, takes: .6 }], [3.2, { look: 'painted', body: {}, takes: .6 }]] },
      scared: { beats: [[0, { look: 'glare', mood: 'firm' }], [.4, { body: { goX: -14, goY: 3, near: -.04 }, takes: 1.6 }]], glances: [] },
      backed_down: { beats: [[0, { look: 'chin', mood: 'firm' }], [.8, { mood: 'smile', nod: 2.5 }]] },
      conceded: { beats: [[0, { look: 'over', mood: 'wide' }], [.8, { look: 'painted', mood: 'smile', nod: 5 }], [1.8, { nod: 3, lids: 1 }], [2.15, { lids: 0, mood: 'glad' }]] },
      fight_won: { beats: [[0, { look: 'left', mood: 'sour', body: { goY: 6, lean: -.03 } }], [1, { look: 'painted' }], [1.8, { look: 'away', takes: 1.3 }]], glances: [] },
      fight_split: { beats: [[0, { look: 'lot', mood: 'sour', body: { goX: 10, goY: 18, lean: .06 } }], [1.3, { look: 'painted', body: { goY: 4 } }], [2.1, { look: 'lot', body: { goX: 9, goY: 16, lean: .055 } }], [3.2, { look: 'painted', mood: 'firm', body: {} }]] },
      fight_lost: { beats: [[0, { look: 'chin', mood: 'glad' }], [.3, { look: 'right', takes: .3 }], [.8, { look: 'left', takes: .3 }], [1.3, { look: 'chin', mood: 'smile' }], [2.1, { look: 'lot', body: { goX: 11, goY: 14, lean: .055 }, takes: .6 }], [3.3, { look: 'painted', body: {}, takes: .6 }]] },
    },
  },
  camper: {
    greeting: {
      first: { beats: [[0, { look: 'you', mood: 'wide', takes: .28 }], [.4, { look: 'bow', mood: 'joy' }], [1, { look: 'you' }], [1.6, { look: 'bow', mood: 'sorry' }], [2.2, { look: 'you' }], [3, { mood: 'glad' }]] },
      again: { beats: [[0, { look: 'you', mood: 'wide', takes: .28 }], [1, { mood: 'glad', nod: 3.5 }], [2, { look: 'lot' }], [2.9, { look: 'you', mood: 'sorry' }], [3.9, { mood: 'plain' }]] },
      owes: { beats: [[0, { look: 'you', mood: 'smile' }], [1.1, { look: 'lot' }], [2, { look: 'you', nod: 3.5 }], [2.45, { nod: 3.5 }]] },
      threat: { beats: [[0, { look: 'chin', mood: 'firm' }], [1.4, { look: 'lot' }], [2.2, { look: 'painted', nod: 3 }], [3.1, { mood: 'sorry' }]] },
      fight: { beats: [[0, { look: 'chin', mood: 'cross', body: { goX: 7, goY: 2, near: -.03, lean: .015 }, takes: .36 }], [1.4, { nod: 2.5 }], [2.2, { look: 'painted', mood: 'firm', shiver: 2 }]] },
    },
    cue: {
      firm: { beats: [[0, { look: 'lot', mood: 'firm' }], [1, { look: 'you' }]], glances: ['lot'], every: 8, holds: 'you' },
      nervous: { beats: [[0, { look: 'door', mood: 'sorry', takes: .26 }], [1, { look: 'you', takes: .3 }]], glances: ['door'], every: 3, turns: 1 },
    },
    refused: { beats: [[0, { mood: 'sorry', shake: 3, shiver: 60 }], [1.7, { look: 'chin', mood: 'firm' }]], glances: [] },
    stance: {
      guard: { beats: [[0, { look: 'lot', mood: 'sorry' }], [.2, { body: { goX: 10, goY: 26, lean: .13, near: -.03 }, takes: .45 }], [.9, { look: 'up' }]], glances: [] },
      rush: { beats: [[0, { look: 'bow', mood: 'cross', lids: 1, body: { goX: 8, near: -.025, lean: .03 }, takes: .2 }], [.26, { body: { goX: -6, goY: 16, near: .13, lean: -.05 }, takes: .32 }]], glances: [] },
      falter: { beats: [[0, { look: 'bow', mood: 'sorry' }], [.7, { look: 'painted' }], [1.2, { look: 'lot', body: { goX: -6, lean: -.03 } }], [2.2, { look: 'bow' }], [2.9, { look: 'painted' }]], glances: ['lot', 'bow'], every: 4 },
    },
    result: {
      shared: { beats: [[0, { look: 'you', mood: 'glad', nod: 2.5 }], [1.2, { look: 'bow', mood: 'smile' }], [1.8, { look: 'you' }], [2.5, { nod: 4, lids: 1 }], [2.85, { lids: 0 }]] },
      traded: { beats: [[0, { look: 'you', mood: 'joy', takes: .28 }], [.7, { nod: 3 }], [1.9, { look: 'up', mood: 'sorry' }], [3, { look: 'you' }], [3.6, { mood: 'glad' }]] },
      favor: { beats: [[0, { look: 'lot', mood: 'glad' }], [.9, { look: 'you', nod: 3 }], [1.9, { look: 'right', mood: 'wide' }], [3, { look: 'you', mood: 'smile' }]] },
      game_won: { beats: [[0, { look: 'you', mood: 'sorry', shake: 2 }]] },
      game_tied: { beats: [[0, { look: 'you', mood: 'sorry', shake: 2 }]] },
      game_lost: { beats: [[0, { look: 'you', mood: 'sorry', shake: 2 }]] },
      // He goes out backwards with his picture (scenes/meeting.css): « Pardon », and again « Pardon ».
      scared: { beats: [[0, { look: 'bow', mood: 'sorry', takes: .24 }], [.45, { look: 'painted', takes: .26 }], [.95, { look: 'bow', takes: .24 }], [1.5, { look: 'painted', takes: .3 }]], glances: [] },
      backed_down: { beats: [[0, { mood: 'wide' }], [.9, { look: 'lot' }], [1.8, { look: 'painted', lids: 1 }], [2, { lids: 0 }], [2.3, { lids: 1 }], [2.5, { lids: 0 }]] },
      conceded: { beats: [[0, { look: 'you', mood: 'wide', takes: .3 }], [1.1, { look: 'bow', mood: 'smile' }], [1.8, { look: 'you' }], [2.5, { nod: 3.5 }]] },
      fight_won: { beats: [[0, { look: 'down', mood: 'sorry', body: { goX: -6, goY: 24, lean: -.05 }, takes: .6 }], [1.5, { body: { goY: 5 }, takes: .7 }]], glances: [] },
      fight_split: { beats: [[0, { look: 'lot', mood: 'sorry', body: { goY: 16, lean: -.04 } }], [1.4, { look: 'painted', body: { goY: 4 } }], [2.2, { look: 'lot', body: { goY: 13, lean: -.03 } }], [3.3, { look: 'painted', body: {} }]] },
      fight_lost: { beats: [[0, { look: 'painted', mood: 'wide', body: { goY: 4, near: -.01 } }], [1.1, { look: 'lot' }], [2.1, { look: 'painted' }], [2.9, { mood: 'glad' }]] },
    },
  },
};

/** Three people do not move together: one speaks, another looks at who speaks, the third watches you. */
export const GROUPS: { readonly [Who in GroupId]: ActsFor<Omit<Texts['group'][Who], 'name' | 'need' | 'detour' | 'member'>, Acts> } = {
  committee: {
    greeting: {
      chair: { beats: [[0, { look: 'chin', nod: 2 }], [.9, { look: 'painted', nod: 2 }], [2.1, { nod: 2.5 }], [3, { look: 'sheet' }], [4, { look: 'painted', mood: 'glad' }]] },
      apron: { beats: [[.2, { look: 'chair' }], [3.2, { look: 'painted', nod: 2.5 }]] },
      rake: { beats: [[1.3, { look: 'you' }], [2.3, { look: 'painted' }], [3.9, { look: 'you' }], [5.1, { look: 'painted' }]] },
    },
    stance: {
      guard: {
        chair: { beats: [[0, { look: 'chin', mood: 'cross', body: { goX: 3, near: .015 } }]], glances: [] },
        apron: { beats: [[.25, { mood: 'cross', body: { goX: -7, near: .01 } }]], glances: [] },
        rake: { beats: [[.5, { look: 'painted', body: { goX: 8 } }], [1.3, { look: 'you', mood: 'firm' }]], glances: ['painted', 'down'], every: 5 },
      },
      rush: {
        rake: { beats: [[0, { look: 'painted', mood: 'wide' }], [.35, { look: 'road', mood: 'firm', body: { goX: 24, goY: 2, lean: .04 }, takes: .4 }], [.75, { body: { goX: 52, goY: 12, lean: .02 }, takes: .4 }], [1.15, { body: { goX: 64, goY: 26, lean: .03 }, takes: .45 }]], glances: [] },
        chair: { beats: [[.2, { look: 'painted', mood: 'firm' }], [1.3, { nod: 2 }]], glances: [] },
        apron: { beats: [[.5, { look: 'chair' }], [1.6, { look: 'painted', mood: 'firm' }]], glances: [] },
      },
      falter: {
        chair: { beats: [[0, { look: 'sheet', mood: 'firm', nod: 3 }], [.8, { look: 'apron', mood: 'cross', body: { goX: 3, lean: .012 }, takes: .4 }], [1.15, { shake: 2 }], [2.5, { look: 'sheet', nod: 3 }], [3.2, { look: 'apron', nod: 2.5 }]], glances: ['sheet'], every: 3.4, turns: 1 },
        apron: { beats: [[.3, { look: 'chair', mood: 'cross', body: { goX: -13, goY: 7, lean: -.06 }, takes: .45 }], [1.9, { shake: 2 }], [3.5, { nod: 3 }]], glances: ['up'], every: 4, turns: .6 },
        rake: { beats: [[.7, { look: 'apron', mood: 'wide' }], [1.7, { look: 'painted' }], [2.6, { look: 'apron' }], [3.6, { look: 'painted' }]], glances: ['apron'], every: 3, turns: 1 },
      },
    },
    result: {
      paid: {
        chair: { beats: [[0, { mood: 'smile', nod: 3 }], [1.1, { look: 'sheet' }], [1.9, { look: 'painted', body: { near: .02, goY: 2 } }], [3.1, { body: {} }]] },
        apron: { beats: [[.5, { look: 'chair' }], [2.2, { look: 'painted', nod: 2 }]] },
        rake: { beats: [[1.2, { look: 'you', mood: 'joy' }], [2.6, { look: 'painted' }]] },
      },
      bargained: {
        rake: { beats: [[0, { look: 'you', mood: 'joy' }], [1, { look: 'painted' }]] },
        chair: { beats: [[.1, { look: 'chin', mood: 'smile', nod: 3 }], [1.5, { nod: 2 }]] },
        apron: { beats: [[1.3, { look: 'up', mood: 'glad', takes: .7 }], [3, { look: 'painted' }]] },
      },
      waved: {
        chair: { beats: [[0, { nod: 3 }], [1, { look: 'apron', mood: 'glad' }], [2.1, { look: 'painted' }]] },
        apron: { beats: [[.3, { look: 'chair' }], [1.5, { look: 'road', nod: 2 }], [3, { look: 'painted' }]] },
        rake: { beats: [[.9, { look: 'you', mood: 'joy' }], [2.4, { look: 'painted' }]] },
      },
      detour: {
        chair: { beats: [[0, { mood: 'firm' }], [.8, { look: 'road', takes: 1.4 }]], glances: ['sheet'] },
        apron: { beats: [[1.1, { look: 'road', takes: 1.4 }]], glances: [] },
        rake: { beats: [[0, { look: 'you' }], [1.4, { look: 'road', mood: 'wide', takes: 1.2 }]], glances: [] },
      },
      held: {
        chair: { beats: [[0, { look: 'road', mood: 'cross' }], [1.4, { look: 'sheet' }], [2.3, { look: 'road' }]] },
        apron: { beats: [[.2, { look: 'up', mood: 'firm' }], [1.8, { look: 'road' }]] },
        rake: { beats: [[0, { look: 'road', mood: 'wide' }], [1.5, { look: 'down', mood: 'sorry' }]] },
      },
      robbed_half: {
        rake: { beats: [[0, { look: 'down', mood: 'sorry', body: { goX: -3, lean: -.015 } }], [1.4, { look: 'you' }], [2.4, { look: 'down' }]] },
        chair: { beats: [[.2, { look: 'sheet', nod: 1.6 }], [1.4, { look: 'painted', mood: 'glad' }]] },
        apron: { beats: [[0, { look: 'down' }], [1, { look: 'painted', mood: 'glad' }]] },
      },
      robbed: {
        chair: { beats: [[0, { look: 'sheet', nod: 1.4 }], [.6, { nod: 1.4 }], [1.2, { nod: 1.4 }], [1.9, { look: 'road' }], [2.7, { look: 'sheet', nod: 1.4 }], [3.3, { nod: 1.4 }]], glances: ['road'] },
        apron: { beats: [[0, { look: 'down', body: { goX: -8, goY: 18, lean: -.035 }, takes: .6 }], [1.5, { look: 'chair', body: {}, takes: .6, nod: 2 }], [2.8, { look: 'down', body: { goX: -8, goY: 18, lean: -.035 }, takes: .6 }], [4.2, { look: 'painted', body: {}, takes: .6 }]] },
        rake: { beats: [[.4, { look: 'road' }], [1.6, { look: 'you', mood: 'sorry' }], [2.5, { look: 'down' }]] },
      },
    },
  },
  van: {
    greeting: {
      driver: { beats: [[0, { look: 'you', nod: 2.5 }], [1.4, { look: 'painted', nod: 2 }], [2.6, { look: 'her' }], [3.4, { look: 'you', mood: 'firm', nod: 3 }], [4.5, { look: 'painted' }]] },
      crowbar: { beats: [[.5, { look: 'him' }], [1.8, { look: 'painted' }], [3.1, { look: 'aside' }], [4.1, { look: 'painted', mood: 'firm' }]] },
    },
    stance: {
      guard: {
        driver: { beats: [[0, { look: 'chin', mood: 'cross', body: { goX: 4, goY: 2, near: .035 } }]], glances: [] },
        crowbar: { beats: [[.3, { look: 'him' }], [1.2, { look: 'painted', mood: 'firm' }]], glances: ['him'] },
      },
      rush: {
        crowbar: { beats: [[0, { look: 'him', mood: 'firm' }], [.35, { look: 'van', mood: 'cross', body: { goX: -22, goY: -3, near: .02, lean: -.03 }, takes: .4 }], [.75, { body: { goX: -44, goY: 4, near: .045 }, takes: .4 }], [1.15, { body: { goX: -60, near: .06, lean: -.03 }, takes: .45 }]], glances: [] },
        driver: { beats: [[.2, { look: 'her' }], [1.2, { look: 'you', mood: 'firm', nod: 2 }]], glances: [] },
      },
      falter: {
        // It coughs twice.
        crowbar: { beats: [[0, { mood: 'wide', body: { goY: -7 }, takes: .14 }], [.16, { look: 'van', body: { goX: -15, lean: -.075 }, takes: .34 }], [2.3, { body: { goX: -15, goY: -5, lean: -.085 }, takes: .14 }], [2.46, { body: { goX: -15, lean: -.075 }, takes: .34 }]], glances: [] },
        driver: { beats: [[.05, { mood: 'wide', body: { goY: -6 }, takes: .14 }], [.22, { look: 'van', body: { goX: -8, lean: -.05 }, takes: .36 }], [2.35, { body: { goX: -8, goY: -4, lean: -.06 }, takes: .14 }], [2.51, { body: { goX: -8, lean: -.05 }, takes: .36 }]], glances: ['her'], every: 4, turns: .7 },
      },
    },
    result: {
      paid: {
        driver: { beats: [[0, { look: 'down', body: { goX: 4, goY: 14, lean: .03 }, takes: .6 }], [1.3, { look: 'you', body: {}, takes: .6, nod: 3.5 }], [2.4, { look: 'painted' }]] },
        crowbar: { beats: [[.3, { look: 'down', body: { goX: -4, goY: 12, lean: -.03 }, takes: .6 }], [1.8, { look: 'painted', body: {}, takes: .6 }]] },
      },
      bargained: {
        driver: { beats: [[0, { look: 'you', mood: 'smile', nod: 3.5 }], [1.4, { look: 'van' }], [2.9, { look: 'painted' }]] },
        crowbar: { beats: [[.2, { mood: 'glad' }], [1.6, { look: 'van', mood: 'smile' }], [3.2, { look: 'painted', mood: 'glad' }]] },
      },
      waved: {
        driver: { beats: [[0, { look: 'her', nod: 2.5 }], [1.3, { look: 'you', nod: 3 }], [2.3, { look: 'painted' }]] },
        crowbar: { beats: [[.5, { look: 'him', mood: 'firm' }], [1.8, { look: 'aside', mood: 'plain' }], [3, { look: 'painted' }]] },
      },
      detour: {
        driver: { beats: [[0, { look: 'you', mood: 'firm' }], [1, { look: 'van', takes: 1.4 }]], glances: [] },
        crowbar: { beats: [[.4, { look: 'van', takes: 1.4 }], [2.6, { look: 'him', shake: 1.5 }]], glances: [] },
      },
      held: {
        crowbar: { beats: [[0, { look: 'van', mood: 'wide', body: { goX: -11, lean: -.055 }, takes: .36 }], [1.6, { look: 'painted', mood: 'cross', body: {}, takes: .6 }]] },
        driver: { beats: [[.06, { look: 'van', mood: 'wide', body: { goX: -6, lean: -.04 }, takes: .36 }], [1.5, { look: 'you', mood: 'cross', body: {}, takes: .6 }]] },
      },
      robbed_half: {
        driver: { beats: [[0, { look: 'her', mood: 'glad' }], [1.1, { look: 'painted' }]] },
        crowbar: { beats: [[.1, { look: 'down' }], [1, { look: 'painted', mood: 'smile' }]] },
      },
      robbed: {
        driver: { beats: [[0, { look: 'down', body: { goX: 4, goY: 14, lean: .03 }, takes: .6 }], [1.5, { look: 'you', mood: 'glad', body: {}, takes: .6, nod: 3.5 }], [2.6, { look: 'painted' }]] },
        crowbar: { beats: [[0, { look: 'aside' }], [.9, { look: 'down', body: { goX: -4, goY: 12, lean: -.03 }, takes: .6 }], [2.2, { look: 'painted', mood: 'glad', body: {}, takes: .6 }]] },
      },
    },
  },
};

/** The one of them the player knows, at their back: what is told of them, and what they do when they have let you pass. */
export const WITNESSES: { readonly [Who in GroupId]: ActsFor<Texts['group'][Who]['member'], Act> & { readonly waved: Act } } = {
  committee: {
    known: { beats: [[0, { look: 'painted', mood: 'plain' }], [.6, { look: 'away', mood: 'wide' }], [2.6, { look: 'painted' }], [2.95, { look: 'away' }]], glances: ['painted'], turns: .2 },
    owes: { beats: [[.5, { mood: 'smile', nod: 5 }], [1.5, { mood: 'glad' }]] },
    grudge: { beats: [[0, { look: 'left', mood: 'cross' }], [1.4, { look: 'glare' }]], glances: ['left'] },
    waved: { beats: [[0, { mood: 'smile', nod: 3 }], [1, { look: 'chin', body: { goY: -6 } }], [2.4, { look: 'painted', body: {} }]] },
  },
  van: {
    known: { beats: [[0, { look: 'you', mood: 'wide', takes: .28 }], [.7, { look: 'down', mood: 'sorry', lids: .5 }]], glances: ['you'], every: 6 },
    owes: { beats: [[.2, { look: 'right', mood: 'glad', nod: 2 }], [1.7, { look: 'you', mood: 'smile', nod: 2 }]] },
    grudge: { beats: [[0, { mood: 'wide', nod: 4, body: { goY: -5 }, takes: .2 }], [.6, { mood: 'cross', body: {} }]] },
    waved: { beats: [[0, { look: 'right', mood: 'glad' }], [1.1, { look: 'you', mood: 'smile', nod: 3.5 }]] },
  },
};

/** What they do while a line of theirs is heard, by the second of its recording (scenes/migration.ts). */
export const SAID: Partial<Readonly<Record<VoiceId, Act>>> = {
  vo_fifth_grill: { beats: [[0, { look: 'you', mood: 'glad', takes: .28 }], [1.85, { look: 'up', mood: 'wide' }], [2.75, { look: 'door', mood: 'plain' }], [3.5, { look: 'you', mood: 'smile' }]] },
  vo_fifth_woods: { beats: [[0, { look: 'you', mood: 'sorry' }], [2.7, { look: 'door', mood: 'wide' }], [3.65, { look: 'down', mood: 'sorry' }], [4.35, { look: 'you', shake: 1.5 }]] },
  vo_fifth_two: { beats: [[0, { look: 'door', mood: 'sorry' }], [1.15, { look: 'you' }], [2.35, { mood: 'wide' }], [3.4, { mood: 'sorry' }]] },
  vo_fifth_one: { beats: [[0, { look: 'door', mood: 'sorry' }], [1.25, { look: 'you' }], [2.3, { mood: 'wide' }], [3.2, { mood: 'sorry' }]] },
  vo_fifth_now: { beats: [[0, { look: 'door', mood: 'sorry' }], [1.9, { look: 'you' }], [2.9, { mood: 'wide' }], [3.8, { mood: 'sorry' }]] },
  vo_fifth_deal: { beats: [[0, { look: 'lot' }], [1, { look: 'painted', mood: 'glad' }], [2, { look: 'aside', mood: 'wry' }], [2.9, { shake: 1.2 }], [4, { look: 'over', mood: 'smile' }], [5.4, { look: 'painted' }]] },
};

/** What is said, then what is told of them: in the order it is read. */
function inTurn(first: Act, then: Act): Act {
  const after = first.beats.at(-1)![0] + 1;
  return { ...first, ...then, beats: [...first.beats, ...then.beats.map(([at, does]) => [after + at, does] as const)] };
}

interface Cast {
  readonly picture: PictureName;
  readonly acts: Acts;
  readonly witness?: { readonly picture: PictureName; readonly act: Act };
}

/** Who is on a card, and what its words have them do. */
function castOf(who: RivalId | GroupId, state: GameState, arrival: Encounter | null, guarded: boolean, resolution: Resolution | null): Cast {
  const { encounter } = state, known = arrival?.kind === 'ambush' && arrival.member ? arrival : null;
  if (who === 'committee' || who === 'van') {
    const lines = GROUPS[who];
    // The same stance after another blow is taken again. To choose what to pay, and not to, is to hear nothing new.
    const acts = resolution ? lines.result[resolution.outcome as keyof typeof lines.result]
      : encounter?.stage === 'fight' ? { ...lines.stance[stanceOf(encounter.fight)] } : lines.greeting;
    if (!known) return { picture: who, acts };
    const tells = WITNESSES[who], standing = known.memberStanding === 'stranger' ? 'known' : known.memberStanding;
    const act = resolution?.outcome === 'waved' ? tells.waved : resolution || encounter?.stage === 'fight' ? { beats: [] } : tells[standing];
    return { picture: who, acts, witness: { picture: known.member === 'camper' && standing === 'grudge' ? 'guarded' : known.member!, act } };
  }
  const lines = RIVALS[who], picture = guarded ? 'guarded' : who;
  let act: Act = { beats: [] };
  if (resolution) act = lines.result[resolution.outcome as keyof typeof lines.result] ?? act;
  else if (encounter?.kind === 'dispute') {
    act = encounter.stage === 'fight' ? lines.stance[stanceOf(encounter.fight)]
      : encounter.stage === 'refused' ? lines.refused
      : encounter.receiptAnswered && lines.receipt ? lines.receipt
      : inTurn(lines.greeting[greetingOf(acquaintance(state, who))], encounter.yields ? lines.cue.nervous : lines.cue.firm);
  }
  return { picture, acts: { [picture]: act } };
}

/** What a mark is painted on: it goes with them when they move. */
interface Mark { readonly node: Element; readonly who: string; readonly on: 'head' | 'body'; readonly at: Pivot }

/** Those who stand in a meeting. Its card is built again at every answer, and they go on from where they were. */
export class Actors {
  private readonly lead: Portrait;
  private readonly witness: Portrait;
  private marks: readonly Mark[] = [];

  constructor(sharp: () => number) {
    this.lead = new Portrait(sharp);
    this.witness = new Portrait(sharp);
  }

  /** They are on this figure now, and do what its card says. */
  enter(figure: HTMLElement, ...card: Parameters<typeof castOf>): void {
    const { picture, acts, witness } = castOf(...card);
    const face = figure.querySelector<HTMLImageElement>('.meeting-face'), behind = figure.querySelector<HTMLImageElement>('.meeting-witness');
    if (face) this.lead.over(face, picture, acts);
    if (behind && witness) this.witness.over(behind, witness.picture, { [witness.picture]: witness.act });
    this.marks = [...figure.querySelectorAll<SVGElement>('[data-on]')].map(node => {
      const [who = '', on, x, y] = node.dataset.on!.split(' ');
      return { node, who, on: on === 'head' ? on : 'body', at: [Number(x), Number(y)] };
    });
  }

  /** A reply is under the pointer, and what is painted over them has to fall in place. */
  holdStill(on: boolean): void {
    this.lead.holdStill(on);
    this.witness.holdStill(on);
  }

  update(dt: number): void {
    this.witness.update(dt);
    if (!this.lead.update(dt)) return;
    for (const { node, who, on, at } of this.marks) node.setAttribute('transform', this.lead.follows(who, on, at));
  }
}

/** Has their pictures ready for when they are met. */
export function warmMeeting({ encounter }: GameState): void {
  if (!encounter) return;
  if (encounter.kind === 'dispute') return void warmPortraits(encounter.rival, ...(encounter.rival === 'camper' ? ['guarded'] as const : []));
  void warmPortraits(encounter.group, ...(encounter.member ? [encounter.member === 'camper' && encounter.memberStanding === 'grudge' ? 'guarded' : encounter.member] as const : []));
}

// ───────────────────────────── What is painted on them ─────────────────────────────

// The marks live in the coordinates of the original paintings. All the
// information they illustrate (including the price) remains in the dialogue.
function drawing(view: string, marks: string) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', view);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.innerHTML = marks;
  return svg;
}

type Dab = readonly [x: number, y: number, width: number];

/** Marks painted on somebody: on their head, near a point of it, or on the rest of them. */
const on = (who: string, marks: string, head?: Pivot) => `<g data-on="${who} ${head ? 'head' : 'body'} ${(head ?? [0, 0]).join(' ')}">${marks}</g>`;

/** Strokes of the brush, closed and to be filled: each is as wide at a dab as that dab says, and lifts as the painter's do. */
function strokes(...lines: readonly (readonly Dab[])[]): string {
  const at = (...n: number[]) => n.map(v => v.toFixed(1)).join(' ');
  return lines.map(dabs => {
    const side = (way: 1 | -1) => dabs.map(([x, y, width], i) => {
      const [ax, ay] = dabs[i - 1] ?? [x, y], [bx, by] = dabs[i + 1] ?? [x, y];
      const reach = way * width / 2 / (Math.hypot(bx - ax, by - ay) || 1);
      return [x - (by - ay) * reach, y + (bx - ax) * reach] as const;
    });
    // One smooth line through every point of a side.
    const along = (points: ReturnType<typeof side>) => points.map((b, i) => {
      const a = points[i - 1];
      if (!a) return at(...b);
      const [x0, y0] = points[i - 2] ?? a, [x3, y3] = points[i + 1] ?? b;
      return 'C' + at(a[0] + (b[0] - x0) / 6, a[1] + (b[1] - y0) / 6, b[0] - (x3 - a[0]) / 6, b[1] - (y3 - a[1]) / 6, ...b);
    }).join('');
    return `<path d="M${along(side(1))}L${along(side(-1).reverse())}Z"/>`;
  }).join('');
}

function portrait(key: string, guarded: boolean, style: string) {
  const img = el('img', { class: style });
  img.alt = '';
  const src = guarded ? guardedCamperUrl : assetUrl(key);
  if (src) img.src = src;
  return img;
}

// Three throws, three washers on the lid of her biscuit tin. When she
// refuses to play there is nothing to rattle. The ticket stays in her bag:
// the lip of the bag hides its foot, and all of it until it is taken out.
function dealer(plays: boolean, fought: boolean) {
  return drawing('0 0 305 360', `
    ${fought ? on('dealer', `<image href="${plasterUrl}" x="-12.5" y="-5" width="25" height="10" transform="translate(199 122) rotate(13)"/>`, [199, 122]) : ''}
    <clipPath id="dealer-bag"><path d="M150 180H300V262L257 263 254 269 248 276 240 282.4 232 287.4 222 292 212 296 200 299 190 301H150Z"/></clipPath>
    ${on('dealer', `${plays ? [[90,237.6],[112.6,246],[136.4,250.6]].map(([x,y]) => `
      <g transform="translate(${x} ${y}) rotate(19) scale(1 .5)">
        <g class="tin-washer"><image href="${washerUrl}" x="-13" y="-13.5" width="26" height="29"/></g>
      </g>`).join('') : ''}
      <g clip-path="url(#dealer-bag)">
        <g class="dealer-ticket" transform="rotate(-14 235 282)"><image href="${tagUrl}" x="214" y="224" width="42" height="58"/></g>
      </g>`)}
    ${on('dealer', `<g class="spec-glint" fill="#fffdf0">${strokes(
      [[188,83.6,.5],[184.4,90,3.2],[180.6,96.8,.8]], [[192.6,83.2,.4],[189.4,90,1.5],[186.4,96.4,.4]], [[217.6,81.6,.4],[215.4,85.6,2],[213.8,89.8,.5]])}</g>`, [198, 89])}`);
}

/** The lamp on his chest is lit, inside its own rim. */
const lampGlint = (x: number, y: number, r: number) => `
  <g class="lamp-glint" transform="translate(${x} ${y}) scale(${r})">
    <circle r="2.1" fill="#fff3bd" opacity=".38" filter="blur(.6px)"/>
    <circle r="1" fill="#fff3bd" filter="blur(.1px)"/>
    <circle r=".62" fill="#fffef4" filter="blur(.1px)"/>
  </g>`;

function camper(guarded: boolean) {
  return guarded
    ? drawing('0 0 407 480', on('guarded', lampGlint(241, 264, 10)))
    : drawing('0 0 311 360', on('camper', `
      <path class="camper-ink" d="M173 233l13 7 11 22 17 -16 10 -15 12 1 18 -17"
        stroke="#a42f1b" stroke-width="3.5" pathLength="100"/>
      <circle class="camper-ink" cx="254" cy="215" r="7" stroke="#a42f1b" stroke-width="3"/>
      ${lampGlint(177.4, 203, 8)}`));
}

// The strokes she counts with, written on her sheet: along its top, then down its side.
const TALLY: readonly (readonly Dab[])[] = [
  [[26,52,2],[24.6,60,5],[23,74,4.6],[20.6,88,1.6]], [[40.5,50,1.6],[39.4,61,4.6],[37.6,76,5],[36.4,87,2]],
  [[55.4,53,2.4],[53.6,62,5.2],[52.4,75,4.4],[50,90,1.4]], [[69.6,51,1.8],[68.6,63,4.6],[66.6,77,5],[65.6,88.4,2]],
  [[84,52,2.2],[82,64,5],[81.4,77,4.6],[79,89,1.4]],
];

function committee(toll: number) {
  return drawing('0 0 414 360', on('chair', `
    <g transform="translate(184.7 215.3) rotate(12) scale(.556)" fill="#3a2a26">
      ${toll <= TALLY.length ? TALLY.slice(0, toll).map(mark => `<g class="toll-mark">${strokes(mark)}</g>`).join('') : ''}
      <g class="toll-stamp" fill="#a13122">${strokes([[38,66,2],[45,75,6],[53,87,7],[57,86,6],[70,70,6.4],[90,50,5.4],[108,36,1.6]])}</g>
    </g>
    <g class="tin-rattle" fill="#fff6dc">${strokes([[332.2,293,.5],[333,296.6,1.4],[330.8,301.3,.5]],
      [[335.8,287.4,.6],[338.7,291.6,1.8],[339,297,2],[337,302.4,1.6],[332.7,307.4,.5]],
      [[342.4,286,.6],[345.4,291.6,1.9],[345.7,298,2.1],[343.3,304.6,1.7],[338.4,310.6,.5]])}</g>`));
}

function van() {
  return drawing('0 0 401 360', `
    ${on('crowbar', `<g class="bar-glint" fill="#ffeccb">${strokes([[250.5,253.4,.6],[262,242.4,2.4],[275.6,230,.7]], [[279.4,226.2,.5],[293,213.4,2.6],[307.4,200.4,.8]],
      [[311,197.2,.5],[319,190,2],[327.4,181.6,.6]], [[349.6,158.4,.6],[361,148,2.4],[374.6,134.8,.6]], [[362,125.8,.4],[374,123,1.9],[386,129.6,.5]])}</g>`)}
    ${on('driver', `<g class="copper-glint" fill="#fff0c4">${strokes([[127.2,279,.6],[120.4,298,2.6],[113,315.6,.8]], [[107.4,277,.5],[105,297,1.6],[103,312,.5]],
      [[165.4,280,.6],[168.4,299,2.6],[172,316,.8]], [[146.6,288,.5],[152.4,303,1.6],[160,317.4,.5]])}</g>
    <g class="clack" fill="#ffeabb">${strokes([[97,313,.8],[91.4,316,2.2],[83.6,319,.6]], [[103,321.6,.8],[100.4,327.6,2.2],[96,334.6,.6]],
      [[114.4,321.6,.8],[117.4,327.4,2.2],[122,334,.6]])}</g>`)}`);
}

export function meetingFigure(who: RivalId | GroupId, state: GameState, arrival: Encounter | null, guarded: boolean) {
  const group = arrival?.kind === 'ambush' ? arrival : null;
  const lead = portrait((group ? 'por_group_' : 'por_rival_') + who, guarded, 'meeting-face');
  const figure = el('span', { class: 'meeting-figure portrait' });
  figure.setAttribute('aria-hidden', 'true');
  // A rival absent from this roadblock (at the refuge, for example)
  // stays absent even if Hugo knows them. Keep this same face on the result.
  if (group?.member) {
    const witness = portrait('por_rival_' + group.member, group.member === 'camper' && group.memberStanding === 'grudge', 'meeting-witness');
    witness.dataset.standing = group.memberStanding;
    figure.append(witness);
  }
  if (!lead.src) return figure;
  const marks = who === 'committee' ? committee(group?.toll ?? 0)
    : who === 'van' ? van() : who === 'camper' ? camper(guarded)
    : dealer(state.encounter?.kind === 'dispute' && state.encounter.plays && state.encounter.stage === 'open', acquaintance(state, who).fought);
  if (who === 'dealer' || who === 'camper') {
    figure.dataset.standing = acquaintance(state, who).standing;
  }
  figure.style.aspectRatio = `${marks.viewBox.baseVal.width} / ${marks.viewBox.baseVal.height}`;
  figure.append(lead, marks);
  if (state.encounter?.kind === 'dispute') {
    const lot = meetingLot(state.encounter);
    if (lot) figure.append(lot);
  }
  return figure;
}

// The physical split must agree with the ledger even for mixed or odd
// lots. Each piece moves back into its place when the pointer leaves.
function meetingLot(dispute: Dispute) {
  const box = assetUrl('icons_crate');
  // The illustration has room for four pairs. Keep the text alone on
  // older/custom saves with a larger lot rather than depicting a subset.
  if (!box || units(dispute.lot) > 8) return null;
  const crate = el('span', { class: 'meeting-lot', style: { backgroundImage: `url("${box}")` } });
  crate.setAttribute('aria-hidden', 'true');
  const split = splitLot(dispute.lot);
  const items = RESOURCE_IDS.flatMap(id => Array.from({ length: dispute.lot[id] ?? 0 }, (_, i) =>
    ({ id, ours: i < (split.yours[id] ?? 0) })));
  items.sort((a,b) => Number(a.ours) - Number(b.ours));
  items.forEach(({ id, ours }, i) => {
    const icon = assetUrl('icons_' + id);
    if (!icon) return;
    const piece = el('img', { data: { piece: id, side: ours ? 'hugo' : 'rival' } });
    piece.src = icon;
    piece.alt = '';
    piece.style.left = `${(i % 2) * 27 + 17 + (i % 3) * 3}%`;
    piece.style.bottom = `${46 + Math.floor(i / 2) * 11 - (i % 2) * 4}%`;
    crate.append(piece);
  });
  return crate;
}

// Both roadside illustrations are 1280 × 853, cropped centrally to the stage.
// The spare track is on the other side of the van from the committee's gate.
// It lights up in its own two ruts, from the road to where they are lost.
const RUTS: Readonly<Record<GroupId, readonly (readonly Dab[])[]>> = {
  van: [
    [[284,384,36],[274,346,32],[267,306,24],[258,276,16],[245,250,12],[231,238,15],[230,228,14],[248,215,11],[282,203,8],[330,194,5],[366,189,2]],
    [[338,382,38],[327,346,34],[314,306,28],[298,274,22],[278,251,18],[268,236,15],[283,220,11],[312,208,8],[346,198,5],[378,191,2]],
  ],
  committee: [
    [[1026,376,26],[1066,356,25],[1112,334,22],[1130,308,19],[1124,276,17],[1104,250,16],[1092,226,14],[1104,206,12],[1136,190,10],[1180,174,8],[1226,160,6],[1274,151,3]],
    [[1120,384,24],[1164,362,26],[1194,334,24],[1200,306,21],[1186,274,18],[1162,246,15],[1150,224,13],[1160,206,11],[1188,190,9],[1226,175,7],[1274,163,3]],
  ],
};

export function roadGesture(group: GroupId, plate: string) {
  const layer = el('span', { class: 'meeting-road' });
  layer.setAttribute('aria-hidden', 'true');
  const painting = assetUrl(plate);
  layer.append(drawing('0 66.5 1280 720', `
    ${painting ? `
      <mask id="road-ruts"><g fill="#fff" filter="blur(3px)">${strokes(...RUTS[group])}</g></mask>
      <g class="meeting-track"><image href="${painting}" width="1280" height="853" mask="url(#road-ruts)"/></g>` : ''}
    ${group === 'van' ? `
      <g class="van-light" fill="#fff3bd">
        <ellipse cx="900" cy="346" rx="26" ry="24" opacity=".42" filter="blur(7px)"/>
        <path d="M891.6 339.4L896 338 896.2 357 891.8 358.6Z" opacity=".55" filter="blur(.7px)"/>
        <path d="M898 337.4L904.4 334.2 905.4 348.6 899.6 357.4 897.6 352Z" filter="blur(.7px)"/>
        <path d="M899.4 339.6L903.4 337.4 903.8 347.6 900 353Z" fill="#fffef2" filter="blur(.7px)"/>
      </g>` : ''}`));
  return layer;
}
