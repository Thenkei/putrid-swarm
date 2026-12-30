// Development only. Play the actual search panels with isolated deals and no campaign.
import './puzzle-lab.css';
import { BeforeDark, TARGET } from './before-dark';
import { platePoint } from '../scenes/common';
import { FAILED_ATTEMPT_NOISE, LURE_MINUTES } from '../core/street-noise';
import { practiceFind, type FindItem } from '../core/search-find';
import { findPortrait } from '../scenes/search-stories';
import { LOCATIONS, SEARCH_HOURS } from '../core/data/locations';
import { LAST_NIGHT } from '../core/data/waves';
import { PUZZLE_LEVELS, puzzleLevel, type PuzzleLevel } from '../core/difficulty';
import { LOCATION_IDS, type LocationId } from '../core/types';
import { spotRng, type Puzzle } from '../core/scavenge';
import { assetUrl, loadAssets } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, getLang, initLang, line, S, setLang, type Lang } from '../engine/i18n';
import { ScavengePanel } from '../scenes/scavenge';
import { warmProps } from '../scenes/search-props';
import { searchView } from '../scenes/search-views';

const SIDEBAR = 340;
const lab = document.getElementById('lab')!;
const ui = document.getElementById('ui')!;
const stage = document.getElementById('stage')!;
const town = el('div', { class: 'lab-town' });
stage.insertBefore(town, ui);
const spots = LOCATION_IDS.flatMap(id => LOCATIONS[id].spots.map((spot, index) => ({ id, index, key: id + '.' + spot.key })));
type Spot = typeof spots[number];
const params = new URLSearchParams(location.search);
const fresh = () => Math.floor(Math.random() * 0x100000000);
const replay = params.get('seed');
const fixed = replay && /^\d{1,10}$/.test(replay) ? Number(replay) >>> 0 : undefined;
const place = LOCATION_IDS.find(id => id === params.get('run'));
const round = place ? new BeforeDark(place, fixed ?? fresh()) : null;
const compact = matchMedia('(max-width: 1100px), (max-height: 620px), (orientation: portrait)');
const sessionKey = 'putrid-swarm.lab.solved';
const solved = new Set<string>();
try {
  for (const id of sessionStorage.getItem(sessionKey)?.split(',') ?? []) if (id) solved.add(id);
} catch { /* Practice works without browser storage too. */ }

let panel: ScavengePanel | null = null;
let opened: Spot | undefined;
let seed = 0;
let level = PUZZLE_LEVELS.find(l => l === Number(params.get('level'))) ?? 0;
let outcome = '';
let find: FindItem | undefined;
let costs = '';
let ready = false;
const tried = new Set<string>();
const spotId = (spot: Spot) => level + '/' + spot.key;
const done = (spot: Spot) => solved.has(spotId(spot));
const seen = (spot: Spot) => done(spot) || tried.has(spotId(spot));
function puzzleAt({ id, index }: Spot): Puzzle {
  const book: Readonly<Record<string, Puzzle>> = S().scavenge.spots[id];
  return book[LOCATIONS[id].spots[index]!.key]!;
}

function previewFor({ id, index }: Spot, loading: 'lazy' | 'eager') {
  const { plate, spots } = LOCATIONS[id];
  const key = spots[index]!.key;
  const view = searchView(plate, key);
  const preview = el('img');
  preview.alt = '';
  preview.loading = loading;
  preview.style.objectPosition = view?.position ?? 'center';
  const src = view?.src ?? assetUrl(key === 'wreck' ? 'plate_lift_raised' : key === 'records' ? 'plate_records' : 'plate_vachette');
  if (src) preview.src = src;
  return preview;
}

function fit(): void {
  const sidebar = compact.matches ? 0 : SIDEBAR;
  lab.hidden = compact.matches && !!panel;
  town.hidden = compact.matches || !!panel;
  const width = window.innerWidth - sidebar;
  const scale = Math.min(width / 1280, window.innerHeight / 720);
  stage.style.left = `${sidebar + width / 2}px`;
  stage.style.setProperty('--stage-scale', String(scale));
  stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
}

function address(): void {
  const next = new URL(location.href);
  next.searchParams.set('level', String(level));
  if (round) {
    next.searchParams.set('seed', String(round.seed));
    next.searchParams.delete('spot');
  } else if (panel && opened) {
    next.searchParams.set('spot', opened.key);
    next.searchParams.set('seed', String(seed));
  } else {
    next.searchParams.delete('spot');
    next.searchParams.delete('seed');
  }
  history.replaceState(null, '', next);
}

function close(): void {
  panel?.close();
  panel = null;
  render();
  lab.querySelector<HTMLElement>(round ? (round.left ? 'section button:enabled' : '.round-again') : '.lab-next')?.focus({ preventScroll: true });
}

function roundInfo(run: BeforeDark): string {
  return `${run.minutes} min · ${S().streetNoise.label} ${run.noise} · ${line('Essais', 'Tries')} ${run.left}`;
}

function open(spot: Spot, deal = round?.seed ?? fresh(), withHint = false): void {
  if (!ready || round && (!round.left || round.earned(spot.key) || spot.id !== round.place)) return;
  // One board takes the place of another: the room stays in the shade, and the new sheet is laid on it.
  const turned = !!panel;
  panel?.close(true);
  const s = S();
  const { id, index } = spot;
  const def = LOCATIONS[id];
  const entry = def.spots[index]!;
  const puzzle = puzzleAt(spot);
  tried.add(spotId(spot));
  const name = (s.spot[id] as Readonly<Record<string, string>>)[entry.key]!;
  opened = spot;
  seed = deal;
  outcome = '';
  costs = '';
  let spent = SEARCH_HOURS;
  let noise = 0;
  const street = () => round?.noise ?? noise;
  const update = () => {
    if (!round) return;
    const meter = lab.querySelector('.round-meter');
    if (meter) meter.textContent = roundInfo(round);
    current.setForecast(roundInfo(round), spent);
  };
  const heard = (amount: number) => {
    noise += amount;
    if (round) round.noise += amount;
    current.hearStreet(street(), update);
  };
  const finish = (full: boolean) => {
    round?.collect(full);
    if (full) {
      solved.add(spotId(spot));
      try { sessionStorage.setItem(sessionKey, [...solved].join(',')); } catch { /* Keep the in-memory tally. */ }
    }
    outcome = (full ? '✓ ' : '½ ') + name;
    find = practiceFind(entry, full);
    costs = [!full && line('Une boîte sur deux', 'One box of two'), durationLabel(spent),
      noise ? s.streetNoise.label + ' +' + noise : line('Sans bruit', 'Quiet')].filter(Boolean).join(' · ');
    close();
  };
  const current: ScavengePanel = new ScavengePanel(puzzle, name, entry, def.plate, spotRng(seed, id, entry.key, 'lab'), level,
    () => finish(true), close, () => { round?.start(spot.key); update(); },
    (message, present = show => show()) => {
      heard(FAILED_ATTEMPT_NOISE);
      const bill = () => ({
        spent, noise, ...(round && { street: round.noise, divertedAt: round.divertedAt, retry: round.left > 0, info: roundInfo(round) }),
      });
      present(() => current.showFailure(message, again => open(spot, deal, again.hint), {
        practice: bill(),
        ...(round?.canDistract(noise) && { lure: () => {
          if (!round.distract(noise)) return null;
          spent += LURE_MINUTES / 60;
          update();
          return { practice: bill() };
        } }),
      }));
    },
    heard, {
      ...(round && { initialNoise: round.noise, divertedAt: round.divertedAt, forecast: roundInfo(round) }),
      mowerPresent: level === 0, takeBox: () => finish(false),
      onFumble: minutes => {
        const lost = round?.spend(minutes) ?? minutes;
        spent += lost / 60;
        if (round) update();
        else current.setForecast(undefined, spent);
        return lost;
      },
    },
  );
  panel = current;
  current.root.classList.toggle('turned', turned);
  ui.append(current.root);
  render();
  current.focus(withHint);
}

/** A first lap samples every gesture. Then visit the other rooms before returning to unfinished deals. */
function nextSpot(played: ReadonlySet<Puzzle['kind']>): Spot {
  const start = opened ? spots.indexOf(opened) + 1 : 0;
  const order = [...spots.slice(start), ...spots.slice(0, start)];
  return order.find(spot => !played.has(puzzleAt(spot).kind))
    ?? order.find(spot => !seen(spot)) ?? order.find(spot => !done(spot)) ?? order[0]!;
}

function challengeLink(id?: LocationId, seed?: number) {
  const url = new URL(location.pathname, location.href);
  url.searchParams.set('level', String(level));
  if (id) url.searchParams.set('run', id);
  if (seed !== undefined) url.searchParams.set('seed', String(seed));
  return url.href;
}

function roundTitle(run: BeforeDark) {
  return run.score === 6 && !run.noise ? line('Sans un bruit', 'Silent sweep')
    : run.score >= TARGET ? line('Contrat rempli', 'Target met') : !panel && !run.left ? line('La nuit tombe', 'Nightfall') : line('Avant la nuit', 'Before dark');
}

function roundHeader(run: BeforeDark) {
  const L = line;
  const ended = !panel && !run.left;
  const link = (text: string, href: string, cls = '') => {
    const a = el('a', { text, class: cls });
    a.href = href;
    return a;
  };
  return el('header', { class: 'lab-round' }, [
    el('div', { class: 'lab-row' }, [
      el('h2', { text: roundTitle(run) }),
      el('b', { class: 'lab-score', text: ended ? run.score + ' pts' : `${run.score} / ${TARGET} pts` }),
    ]),
    el('p', { class: 'round-meter', text: roundInfo(run) }),
    el('p', { text: ended ? L('Fin de la tournée.', 'The visit is over.') :
      L('Visez 4 pts. Fouille complète +2, une boîte +1. Trois bruits coûtent un essai.',
        'Aim for 4 pts. Full search +2, one box +1. Three noises cost a try.') }),
    outcome && el('p', { class: 'round-find', text: outcome + ' · ' + costs }),
    !panel && el('div', { class: 'lab-row round-links' }, [
      link(L('Carnet', 'Practice'), challengeLink()),
      link(L('Rejouer', 'Replay'), challengeLink(run.place, run.seed), 'round-again'),
      link(L('Nouvelle donne', 'New deal'), challengeLink(run.place)),
    ]),
  ]);
}

function render(): void {
  fit();
  if (ready) address();
  const s = S();
  const L = line;
  const fr = getLang() === 'fr';
  const refresh = () => {
    costs = '';
    outcome = '';
    if (opened && panel) open(opened, seed);
    else render();
  };
  const language = (lang: Lang) => el('button', {
    class: getLang() === lang ? 'on' : '', text: lang.toUpperCase(),
    onClick: () => { if (getLang() !== lang) { setLang(lang); refresh(); } },
  });
  const difficulty = (value: PuzzleLevel) => {
    const days = Array.from({ length: LAST_NIGHT }, (_, i) => i + 1).filter(day => puzzleLevel({ day }) === value);
    return el('button', {
      class: level === value ? 'on' : '', text: `${fr ? 'J' : 'D'}${days[0]}–${days.at(-1)}`,
      title: `${L('Niveau', 'Level')} ${value}`,
      onClick: () => { if (level !== value) { level = value; refresh(); } },
    });
  };
  const count = spots.filter(done).length;
  const kinds: Record<Puzzle['kind'], string> = fr ? {
    stack: 'Pile', rings: 'Bagues', pins: 'Goupilles', circuit: 'Circuit', timing: 'Prise', haul: 'Traction', howl: 'Larsen',
    scale: 'Pesée', rummage: 'Tri', reach: 'Piège', records: 'Lancer', directory: 'Tournée', vachette: 'Course',
  } : {
    stack: 'Stack', rings: 'Rings', pins: 'Pins', circuit: 'Circuit', timing: 'Catch', haul: 'Haul', howl: 'Howl',
    scale: 'Scale', rummage: 'Sort', reach: 'Reach', records: 'Throw', directory: 'Route', vachette: 'Gates',
  };
  const played = new Set(spots.filter(seen).map(spot => puzzleAt(spot).kind));
  const next = nextSpot(played);
  const nextTitle = (opened ? L('Suivante', 'Next') : L('Commencer', 'Start')) + ' · ' + kinds[puzzleAt(next).kind] + ' →';
  const tally = `${played.size}/${Object.keys(kinds).length} ${L('jeux essayés', 'games tried')}`;
  const header = round ? roundHeader(round) : el('header', {}, [
    el('div', { class: 'lab-row' }, [
      el('h2', { text: L('Fouilles', 'Scavenging') }),
      el('div', { class: 'lab-switch' }, [language('fr'), language('en')]),
    ]),
    el('div', { class: 'lab-row' }, [
      el('div', { class: 'lab-switch' }, PUZZLE_LEVELS.map(difficulty)),
      el('b', { class: 'lab-score', text: `${count} / ${spots.length} ${L('réussies','solved')}` }),
    ]),
    el('div', { class: 'lab-progress' }, spots.map(spot => el('i', { class: done(spot) ? 'done' : '' }))),
    el('div', { class: 'lab-actions' }, [
      el('button', { class: 'lab-next', disabled: !ready, text: nextTitle, onClick: () => open(next) }),
      opened && el('button', { text: L('Rejouer', 'Replay'), onClick: () => open(opened!, seed) }),
    ]),
    outcome ? el('p', { class: 'lab-find' }, [
      find ? findPortrait(find) : null,
      el('span', {}, [el('strong', { text: outcome }), costs]),
    ]) : el('p', { text: opened ? tally + L(' · Rejouer garde la donne.', ' · Replay keeps the deal.') : L('13 jeux à essayer sans toucher à la partie.', 'Try all 13 games without changing your save.') }),
  ]);
  header.querySelector('.lab-find')?.setAttribute('role', 'status');
  const pins: HTMLElement[] = [];
  const groups = (round ? [round.place] : LOCATION_IDS).map(id => {
    const names = s.spot[id] as Readonly<Record<string, string>>;
    const { pin, plate } = LOCATIONS[id];
    const local = spots.filter(spot => spot.id === id);
    const left = local.find(spot => !done(spot));
    const place = s.location[id].name;
    const tally = `${local.filter(done).length}/${local.length}`;
    if (!round) pins.push(el('button', {
      class: 'lab-pin' + (left ? '' : ' done'), disabled: !ready,
      style: { left: pin.x * 100 + '%', top: pin.y * 100 + '%' }, onClick: () => open(left ?? local[0]!),
    }, [el('strong', { text: place }), el('small', { text: left ? tally : '✓' })]));
    const art = assetUrl(plate);
    const challenge = el('a', { class: 'lab-challenge', text: L('Défi', 'Challenge') + ' ↗' });
    challenge.href = challengeLink(id);
    challenge.setAttribute('aria-label', L('Avant la nuit', 'Before dark') + ' · ' + place);
    return el('section', {}, [
      el('div', { class: 'lab-place', style: { backgroundImage: art ? `linear-gradient(90deg, #1d100afb, #170c0459), url("${art}")` : '' } },
        [el('h3', { text: place }), !round && challenge]),
      ...local.map(spot => {
        const { kind } = puzzleAt(spot);
        const entry = LOCATIONS[id].spots[spot.index]!;
        const key = entry.key;
        const scored = round?.earned(spot.key);
        const disabled = !ready || !!round && (!!panel || !!scored || !round.left);
        const rank = scored === 1 ? '½' : scored ? '✓' : String(spot.index + 1);
        if (round) {
          const point = platePoint(plate, entry.x, entry.y);
          const pin = el('button', { class: 'round-pin' + (scored ? ' done' : ''), disabled,
            title: names[key]!, text: rank, onClick: () => open(spot),
            style: { left: point.x + 'px', top: point.y + 'px' } });
          pin.setAttribute('aria-label', names[key]!);
          pins.push(pin);
        }
        const preview = previewFor(spot, 'lazy');
        return el('button', {
          class: [opened === spot && panel ? 'active' : '', !round && done(spot) ? 'done' : ''].join(' '),
          data: { spot: spot.key, kind }, disabled, onClick: () => open(spot),
        }, [preview, el('span', { text: (round ? rank + '  ' : '') + names[key]! }), el('small', { text: kinds[kind] })]);
      }),
    ]);
  });
  const scroll = lab.scrollTop;
  lab.replaceChildren(header, ...groups);
  lab.scrollTop = scroll;
  if (opened && panel && !compact.matches) {
    const active = lab.querySelector<HTMLElement>('.active')!;
    if (active.offsetTop < scroll + header.offsetHeight || active.offsetTop + active.offsetHeight > scroll + lab.clientHeight)
      lab.scrollTop = active.offsetTop - header.offsetHeight - 60;
  }
  town.classList.toggle('round-town', !!round);
  const map = assetUrl(round ? LOCATIONS[round.place].plate : panel && opened ? LOCATIONS[opened.id].plate : 'plate_map');
  stage.style.backgroundImage = map ? `url("${map}")` : '';
  if (round) {
    town.replaceChildren(...pins, el('h2', { text: s.location[round.place].name }));
    town.style.setProperty('--sundown', String(.06 + (100 - round.minutes) * .004));
    if (!panel && !round.left) {
      const cards = round.attempts.map(({ key, points }) => {
        const spot = spots.find(item => item.key === key)!;
        const names = s.spot[spot.id] as Readonly<Record<string, string>>;
        const name = names[LOCATIONS[spot.id].spots[spot.index]!.key]!;
        return el('figure', { class: points ? 'kept' : '' }, [
          previewFor(spot, 'eager'), el('figcaption', { text: name }),
          el('b', { text: points ? '+' + points : '×' }),
        ]);
      });
      town.replaceChildren(el('div', { class: 'round-result' }, [
        el('h2', { text: roundTitle(round) + ' · ' + round.score + ' pts' }),
        el('div', {}, cards),
        el('p', { text: roundInfo(round) }),
      ]));
    }
    return;
  }
  town.replaceChildren(...pins, el('div', { class: 'lab-caption' }, [
    outcome && find ? findPortrait(find) : null,
    el('strong', { text: outcome || L('Le village','The village') }),
    el('span', { text: costs || (ready ? L('Choisissez un lieu ou une fouille dans le carnet.', 'Choose a location or a search from the list.') : L('Chargement…', 'Loading…')) }),
  ]));
}

let last = performance.now();
function frame(now: number): void {
  if (document.hasFocus() && !document.hidden) panel?.update(Math.min(0.1, (now - last) / 1000));
  last = now;
  requestAnimationFrame(frame);
}

initLang();
warmProps();
window.addEventListener('resize', fit);
window.addEventListener('blur', () => panel?.pauseCourse());
window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
window.addEventListener('keydown', event => panel?.onKeyDown(event));
render();
requestAnimationFrame(frame);
void audio.preload().catch(() => {});
void loadAssets(() => {}).then(() => {
  ready = true;
  const spot = spots.find(item => item.key === params.get('spot'));
  if (spot && !round) open(spot, fixed);
  else render();
});
