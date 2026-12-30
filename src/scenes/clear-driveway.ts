import { departureTiming } from '../core/car-path';
import { drivewayChoices, drivewayObstacles, type DrivewayChoice, type DrivewayObstacle } from '../core/clear-driveway';
import { LOCATIONS } from '../core/data/locations';
import { clockLabel, isUnlocked, roundTripHours, visitBudget } from '../core/game';
import { sectorOf } from '../core/map';
import { RESOURCE_IDS, SECTOR_IDS, type DeviceTypeId, type GameState } from '../core/types';
import { isFresh } from '../core/yard';
import { audio } from '../engine/audio';
import { el, magnified } from '../engine/dom';
import { durationLabel, fmt, line as L, S } from '../engine/i18n';
import { closeOnAnswer, closeSoftly, type Under } from '../engine/shade';
import { paintDriveway, spotName } from '../render/clear-driveway';
import type { Point } from '../render/projection';
import { resourceChip } from './common';
import { exitLabel, impactCount, impactNames } from './driveway';
import type { MapDraft } from './map';
import './clear-driveway.css';

function reason(obstacle: DrivewayObstacle) {
  switch (obstacle.reason) {
    case 'front': return L('Sortie avant bloquée', 'Forward exit blocked');
    case 'shoulder': return L('Coince le klaxon', 'Pins the horn in place');
    case 'push': return L('Le break va le pousser', 'The wagon will push it');
    default: return L('Casse au passage du break', 'The wagon will break it');
  }
}

function tripLabel(state: GameState, draft?: MapDraft, original = state) {
  const id = draft?.selected;
  if (!id || !isUnlocked(LOCATIONS[id], state.day)) return '';
  const destination = S().location[id].name;
  if (state.hoursLeft + 1e-9 < roundTripHours(LOCATIONS[id])) return destination + L(' · trop tard', ' · too late');
  const budget = visitBudget(state, LOCATIONS[id], draft.searches.get(id));
  const previous = original === state ? budget : visitBudget(original, LOCATIONS[id], draft.searches.get(id));
  const delta = previous.paid === budget.paid ? '' : previous.paid + ' → ';
  return destination + ' · ' + delta + fmt(L('{n} {n:fouille|fouilles}', '{n} {n:search|searches}'), { n: budget.paid })
    + L(' · retour ', ' · back ') + clockLabel(budget.hoursAfterReturn);
}

/** Nothing is paid or committed until the player accepts the picture. */
export class ClearDriveway {
  private readonly obstacles;
  private index = 0;
  private preview: ReturnType<typeof drivewayChoices>;
  private choice: DrivewayChoice | undefined;
  private markers: Point[] = [];
  private readonly resize = new ResizeObserver(() => this.paint());
  private readonly root = el('dialog', { class: 'clear-driveway' });
  private readonly canvas = el('canvas');
  private readonly compare = el('button', { class: 'clear-compare', onClick: () => this.select(undefined) });
  private readonly play = el('button', { class: 'clear-play', onClick: () => {
    if (this.playing) this.pause();
    else {
      this.playing = true;
      if (this.elapsed >= this.duration) this.seek(0);
      this.updatePlay();
    }
  } });
  private readonly slider = el('input', { class: 'clear-slider' });
  private readonly marks = el('div', { class: 'clear-marks' });
  private elapsed = 0;
  private duration = 1;
  private playing = false;
  private readonly summary = el('div', { class: 'clear-summary' });
  private readonly name = el('strong');
  private readonly warning = el('span');
  private readonly instructionLine = el('p');
  private readonly choices = el('div', { class: 'clear-choices' });
  private readonly coverage = el('div', { class: 'clear-coverage' });
  private readonly bill = el('div', { class: 'clear-bill' });
  private readonly trip = el('div', { class: 'clear-trip' });
  private readonly accept = el('button', { class: 'clear-accept', onClick: () => {
    if (this.choice) this.close(this.choice);
  } });

  constructor(private readonly state: GameState, private readonly draft: MapDraft | undefined, deviceId: number | undefined,
    private readonly yard: Under<DrivewayChoice & { type: DeviceTypeId }>) {
    this.obstacles = drivewayObstacles(state);
    this.index = Math.max(0, this.obstacles.findIndex(o => o.device.id === deviceId));
    this.preview = drivewayChoices(state, this.current);
    const title = L('Dégager l’allée', 'Clear the driveway');
    const cancel = el('button', { class: 'clear-cancel', text: L('Annuler', 'Cancel'), onClick: () => this.close() });
    const arrow = (delta: number) => {
      const node = el('button', { text: delta < 0 ? '‹' : '›', disabled: this.obstacles.length < 2,
        title: delta < 0 ? L('Défense précédente', 'Previous defense') : L('Défense suivante', 'Next defense'),
        data: { step: String(delta) }, onClick: () => this.step(delta) });
      node.setAttribute('aria-label', node.title);
      return node;
    };
    this.slider.type = 'range';
    this.slider.min = '0';
    this.slider.max = '1000';
    this.slider.step = '5';
    this.slider.setAttribute('aria-label', L('Position du break', 'Wagon position'));
    this.slider.addEventListener('pointerdown', () => this.pause());
    this.slider.addEventListener('input', () => {
      this.pause();
      this.seek(this.slider.valueAsNumber / 1000 * this.duration);
    });
    this.root.setAttribute('aria-label', title);
    this.summary.setAttribute('role', 'status');
    this.root.append(
      el('header', {}, [el('h2', { text: title }), el('time', { text: clockLabel(state.hoursLeft) }), cancel]),
      el('section', { class: 'clear-picture' }, [
        el('div', { class: 'clear-glass' }, [this.canvas]),
        el('div', { class: 'clear-film' }, [this.play, el('div', {}, [this.slider, this.marks])]),
        el('div', { class: 'clear-result' }, [this.compare, this.summary]),
      ]),
      el('section', { class: 'clear-controls' }, [
        el('div', { class: 'clear-selector' }, [arrow(-1), el('div', {}, [this.name, this.warning]), arrow(1)]),
        el('div', { class: 'clear-slots' }, [
          this.instructionLine,
          this.choices,
        ]),
        this.coverage, this.bill, this.trip, this.accept,
      ]),
    );
    this.canvas.addEventListener('click', event => {
      const rect = this.canvas.getBoundingClientRect();
      const distance = (p: Point) => Math.hypot(p.x - (event.clientX - rect.x), p.y - (event.clientY - rect.y));
      const closest = this.markers.map((p, index) => ({ index, distance: distance(p) })).sort((a,b) => a.distance - b.distance)[0];
      if (closest && closest.distance <= 24 * magnified(this.canvas)) this.select(this.preview.choices[closest.index]);
    });
    this.root.addEventListener('cancel', event => { event.preventDefault(); this.close(); });
    this.root.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (event.target !== this.slider && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        this.step(event.key === 'ArrowLeft' ? -1 : 1);
      }
      const slot = ['a', 'b', 'c'].indexOf(event.key.toLowerCase());
      if (slot >= 0 && this.preview.choices[slot]?.target) this.select(this.preview.choices[slot]);
    });
    document.body.append(this.root);
    this.list();
    this.root.showModal();
    this.resize.observe(this.canvas);
    this.compare.focus();
  }

  private get current() { return this.obstacles[this.index]!; }

  private step(delta: number) {
    if (this.obstacles.length < 2) return;
    this.index = (this.index + delta + this.obstacles.length) % this.obstacles.length;
    this.preview = drivewayChoices(this.state, this.current);
    this.list();
    audio.play('camera');
  }

  private list() {
    const { device } = this.current;
    this.name.textContent = S().device[device.type].name + ' · ' + (this.index + 1) + '/' + this.obstacles.length;
    this.root.dataset.type = device.type;
    this.choices.replaceChildren(...this.preview.choices.map((choice, index) =>
      el('button', { text: choice.target ? spotName(index) : L('Démonter', 'Dismantle'),
        data: { spot: choice.target ? spotName(index) : 'remove' }, onClick: () => this.select(choice) })));
    this.select(undefined);
  }

  private select(choice: DrivewayChoice | undefined) {
    const before = this.state;
    const { device } = this.current;
    const state = choice?.state ?? before;
    const plan = choice?.plan ?? this.preview.before;
    this.choice = choice;
    this.elapsed = 0;
    this.duration = departureTiming(plan.route).duration;
    this.slider.value = '0';
    this.marks.replaceChildren(...plan.impacts.map(hit => el('i', {
      class: hit.after.broken ? 'break' : 'push', style: { left: 100 * hit.at / this.duration + '%' },
    })));
    this.pause();
    this.warning.textContent = !choice ? reason(this.current) : choice.target
      ? L('Nouvelle position · ', 'New position · ') + spotName(this.preview.choices.indexOf(choice))
      : L('Démontage prévu', 'To be removed');
    this.instructionLine.textContent = plan.frontBlockers.length && plan.impacts.length
      ? fmt(L('Encore {n} {n:obstacle|obstacles} sur la sortie avant.', '{n} {n:obstacle|obstacles} left on the forward route.'),
        { n: plan.frontBlockers.length })
      : L('Choisissez un emplacement ou démontez la défense.', 'Pick a spot or take the defense down.');
    this.root.dataset.view = choice ? 'after' : 'before';
    this.compare.textContent = L('Avant', 'Before');
    this.compare.setAttribute('aria-pressed', String(!choice));
    this.choices.querySelectorAll('button').forEach((b, i) =>
      b.setAttribute('aria-pressed', String(this.preview.choices[i] === choice)));
    this.summary.replaceChildren(el('strong', { text: exitLabel(plan) }),
      el('span', { class: plan.impacts.length ? 'risk' : 'clear',
        text: impactCount(plan.impacts) || L('Passage libre', 'Driveway clear') }));
    const { cover, departureCover } = this.preview, next = choice?.cover ?? departureCover;
    const changed = SECTOR_IDS.filter(side => cover[side] !== next[side] || cover[side] !== departureCover[side]);
    const sectors = changed.length ? changed : [sectorOf(device.x, device.y)];
    this.coverage.textContent = L('Pièges au retour · ', 'Traps on return · ') +
      sectors.map(s => S().sector[s] + ' ' + cover[s] + (next[s] === cover[s] ? '' : ' → ' + next[s])).join(' · ');
    this.coverage.classList.toggle('risk', changed.some(s => next[s] < cover[s]));
    this.bill.replaceChildren();
    if (choice) {
      const hours = state.hoursLeft - before.hoursLeft;
      const chips = RESOURCE_IDS.flatMap(id => {
        const amount = state.inventory[id] - before.inventory[id];
        return amount ? [resourceChip(id, (amount > 0 ? '+' : '−') + Math.abs(amount))] : [];
      });
      this.bill.append(...chips, Math.abs(hours) > 1e-9 ? (hours > 0 ? '+' : '−') + durationLabel(Math.abs(hours))
        : chips.length ? '' : L('Temps et stock intacts', 'No time or supplies spent'));
    } else {
      this.bill.textContent = this.instruction();
    }
    const trip = tripLabel(state, this.draft, before);
    this.trip.hidden = !trip;
    this.trip.textContent = trip;
    const place = this.draft?.selected;
    this.trip.classList.toggle('risk', !!place && state.hoursLeft + 1e-9 < roundTripHours(LOCATIONS[place]));
    this.accept.disabled = !choice;
    this.accept.textContent = !choice ? L('Valider', 'Confirm')
      : !choice.target ? L('Confirmer le démontage', 'Confirm dismantling')
      : (isFresh(device, before.day) ? L('Déplacer en ', 'Move to ') : L('Reconstruire en ', 'Rebuild at '))
        + spotName(this.preview.choices.indexOf(choice));
    this.paint();
  }

  private instruction() {
    if (this.preview.short === 'no_time') return L('Trop tard pour remonter', 'Too late to rebuild');
    if (this.preview.short === 'cannot_afford') return L('Stock insuffisant pour remonter', 'Short on supplies to rebuild');
    if (!this.preview.choices.length) return L('Aucun passage plus sûr', 'No safer route here');
    return this.preview.choices[0]?.target ? L('Choisissez une lettre sur le terrain.', 'Pick a letter in the yard.')
      : L('Aucune place libre à proximité.', 'No nearby space available.');
  }

  private updatePlay() {
    this.play.textContent = this.playing ? 'Ⅱ' : this.elapsed >= this.duration ? '↺' : '▶';
    this.play.title = this.playing ? 'Pause' : L('Essayer la manœuvre', 'Preview maneuver');
    this.play.setAttribute('aria-label', this.play.title);
    this.play.setAttribute('aria-pressed', String(this.playing));
  }

  pause() {
    this.playing = false;
    this.updatePlay();
  }

  private seek(t: number) {
    this.elapsed = Math.min(t, this.duration);
    this.slider.value = String(1000 * this.elapsed / this.duration);
    if (this.elapsed === this.duration) this.pause();
    if (!this.choice) {
      // The collision can be hidden behind the wagon itself. Identify it on the same frame.
      const last = this.preview.before.impacts.filter(hit => hit.at <= this.elapsed).at(-1);
      const text = this.elapsed === 0 ? this.instruction() : last ? impactNames([last]) : L('Manœuvre à blanc', 'Test maneuver');
      if (this.bill.textContent !== text) this.bill.textContent = text;
    }
    this.paint();
  }

  update(dt: number) {
    if (!this.playing) return;
    const plan = this.choice?.plan ?? this.preview.before;
    for (const hit of plan.impacts) {
      if (this.elapsed < hit.at && hit.at <= this.elapsed + dt) {
        audio.play(hit.after.broken ? 'broken' : 'horn', .35);
      }
    }
    this.seek(this.elapsed + dt);
  }

  private paint() {
    if (!this.root.open) return;
    this.markers = paintDriveway(this.canvas, this.choice?.state ?? this.state, this.choice?.plan ?? this.preview.before,
      this.current.device, this.preview.choices, this.choice, this.elapsed);
  }

  dispose() {
    this.resize.disconnect();
    this.root.close();
    this.root.remove();
  }

  private close(choice?: DrivewayChoice) {
    const gone = () => {
      this.dispose();
      this.yard.gone();
    };
    if (choice) closeOnAnswer(this.root, () => this.yard.decided({ ...choice, type: this.current.device.type }), gone);
    else closeSoftly(this.root, gone);
  }
}
