// What the player sees of an encounter: who is there, what is at stake, what each way out
// costs, and how it ended. The rules live in core/encounters; nothing here decides an outcome.

import { DAY_HOURS, LOCATIONS } from '../core/data/locations';
import { weekdayOf } from '../core/calendar';
import { radioAppraisal } from '../core/appraisal';
import { epicFlag } from '../core/epics';
import { ENCOUNTER } from '../core/data/rivals';
import {
  acquaintance,
  act,
  choicesOf,
  deliveryAfterPayment,
  spareHours,
  suggestPayment,
  fightHours,
  greetingOf,
  stanceOf,
  units,
  washerTotal,
  type Action,
  type Choice,
  type Exchange,
  type MovePreview,
  type Resolution,
  type Step,
} from '../core/encounters';
import { clockLabel, daylightMinutes } from '../core/game';
import { digitShortcut } from '../engine/bindings';
import type { Ambush, Cost, Dispute, Encounter, Fight, GameState, GroupId, ResourceId, RivalId } from '../core/types';
import { RESOURCE_IDS, RIVAL_IDS } from '../core/types';
import { STAGE_H, STAGE_W, type App, type Scene } from '../engine/app';
import { assetUrl } from '../engine/assets';
import { audio } from '../engine/audio';
import { el, putAway } from '../engine/dom';
import { S, fmt, daylightLabel, durationLabel, line } from '../engine/i18n';
import { unasked } from '../engine/unasked';
import { daylightMeter, costLine, inventoryBar, drawPlate, returnCargoBar, lootSfx, oneArmed, resourceChip } from './common';
import { goHomeStretch } from './flow';
import { confirmConvoy } from './day-choices';
import { WashersBoard, type Landing, type Side } from './washers';
import { choiceDetails, paymentWork } from './meeting-work';
import { CamperPocket } from './camper-pocket';
import { blowTimes, carryOn, comeIn, knockPlace, standing } from './meeting-flow';
import { Actors, meetingFigure, roadGesture, warmMeeting } from './meeting-gestures';
import { desktopClock } from './yard-desktop';
import './location-hud.css';
import './met.css';
import './meeting.css';

export interface PanelHost {
  /** The game state changed: whatever shows the clock or the boot is out of date. */
  changed(): void;
  /** The player has read how it ended. */
  closed(resolution: Resolution): void;
  /** The player wants to look around before answering. Absent when the encounter cannot wait. */
  later?(): void;
}

const isRival = (who: RivalId | GroupId): who is RivalId => RIVAL_IDS.includes(who as RivalId);

/** The name the player knows someone by. */
export function nameOf(who: RivalId | GroupId): string {
  const s = S().encounter;
  return isRival(who) ? s.rival[who].name : s.group[who].name;
}

/** What a survivor now thinks of the player, when this encounter changed it. */
export function memoryLine(standing: Resolution['standing'] | undefined): string | null {
  const s = S().encounter.standing;
  if (!standing || standing.before === standing.after) return null;
  const name = nameOf(standing.rival);
  if (standing.after === 'owes') return fmt(s.owes, { name });
  if (standing.after === 'grudge') return fmt(s.grudge, { name });
  return fmt(standing.before === 'grudge' ? s.settled : s.quits, { name });
}

type Reaction = 'brace' | 'offer' | 'release' | 'receipt' | 'hit' | 'opening' | '';

function resultReaction(outcome: Resolution['outcome']): Reaction {
  switch (outcome) {
    case 'shared': case 'traded': case 'favor': case 'paid': case 'bargained':
      return 'offer';
    case 'conceded': case 'backed_down': case 'detour': case 'waved': case 'scared':
      return 'release';
    default:
      return '';
  }
}

export class EncounterPanel {
  private modal: HTMLElement | null = null;
  // The encounter is removed from the save before the result is shown.
  private arrival: Encounter | null = null;
  private resolution: Resolution | null = null;
  private exchange: Exchange | null = null;
  private payment: Record<ResourceId, number> | null = null;
  private board: WashersBoard | null = null;
  private pocket: CamperPocket | null = null;
  private readonly actors: Actors;
  private backgroundWasInert = false;
  private previousFocus: HTMLElement | null = null;
  private choiceSize?: ResizeObserver;
  /** What the number keys do in the view on screen. */
  private keys: (() => void)[] = [];

  constructor(
    private readonly app: App,
    private readonly parent: HTMLElement,
    private readonly background: HTMLElement,
    private readonly host: PanelHost,
  ) {
    this.actors = new Actors(() => app.pixelRatio);
    warmMeeting(this.state);
  }

  private get state(): GameState {
    if (!this.app.state) throw new Error('EncounterPanel needs a running game');
    return this.app.state;
  }

  get open(): boolean {
    return this.modal !== null;
  }

  /** Opens on the encounter in progress, at whatever stage it was left. */
  show(): void {
    if (!this.state.encounter && !this.resolution) return;
    this.arrival = this.state.encounter;
    this.render();
  }

  hide(): void {
    this.onBlur();
    this.choiceSize?.disconnect();
    if (this.modal) {
      putAway(this.modal);
      this.background.inert = this.backgroundWasInert;
      if (this.previousFocus?.isConnected) this.previousFocus.focus({ preventScroll: true });
      this.previousFocus = null;
    }
    this.modal = null;
    this.board = null;
    this.keys = [];
  }

  onBlur(): void {
    this.pocket?.pause();
  }

  update(dt: number): void {
    this.board?.update(dt);
    this.pocket?.update(dt);
    this.actors.update(dt);
  }

  /** Returns true when the key was for the panel. */
  onKeyDown(code: string, event: KeyboardEvent): boolean {
    if (!this.modal) return false;
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.isComposing || event.repeat) return true;
    if (this.payment && code === 'Escape') {
      event.preventDefault();
      this.cancelPayment();
      return true;
    }
    const activate = code === 'Space' || code === 'Enter' || code === 'NumpadEnter';
    if (activate && event.target instanceof HTMLButtonElement && this.modal.contains(event.target)) return true;
    if (this.board) {
      if (activate) { event.preventDefault(); this.board.throw(); }
      return true;
    }
    if (code === 'Escape') {
      const later = this.modal.querySelector<HTMLButtonElement>('.meeting-later');
      if (later) { event.preventDefault(); later.click(); }
      return true;
    }
    if (code === 'ArrowDown' || code === 'ArrowUp') {
      const answers = [...this.modal.querySelectorAll<HTMLButtonElement>('.choices > .choice')];
      if (answers.length) {
        event.preventDefault();
        const index = answers.findIndex(button => button === document.activeElement);
        const next = code === 'ArrowDown' ? index + 1 : (index < 0 ? 0 : index) - 1;
        answers[(next + answers.length) % answers.length]?.focus();
      }
      return true;
    }
    const digit = digitShortcut(event);
    const handler = digit ? this.keys[Number(digit) - 1] : activate && this.resolution ? this.keys[0] : undefined;
    if (handler) { event.preventDefault(); handler(); }
    return true;
  }

  // ───────────────────────────── Acting ─────────────────────────────

  private apply(action: Action): Step | null {
    const result = act(this.state, action);
    if (!result.ok) {
      audio.play('deny');
      this.app.toast(S().err.generic, 'error');
      return null;
    }
    this.app.state = result.value.state;
    this.app.save();
    this.host.changed();
    return result.value;
  }

  private choose(choice: Choice, confirmed = false): void {
    if (choice.blocked) {
      audio.play('deny');
      return;
    }
    if (!confirmed && choice.maxHours && !confirmConvoy(this.state, spareHours(this.state) - choice.maxHours,
      () => this.choose(choice, true), choice.maxHours > choice.hours)) return;
    const encounter = this.state.encounter;
    if (choice.id === 'pay') {
      if (encounter?.kind !== 'ambush' || !this.state.outing) return;
      audio.play('click');
      this.payment = suggestPayment(this.state, encounter);
      this.render();
      return;
    }
    const step = this.apply({ type: choice.id });
    if (!step) return;
    this.exchange = step.exchange;
    this.resolution = step.resolution;
    this.sound(choice, step);
    const brace = choice.id === 'threaten' || choice.id === 'fight' || choice.id === 'defend';
    this.render(choice.id === 'showReceipt' ? 'receipt' : brace ? 'brace' : '');
    // The last exchange of a fight: whoever strikes blow after blow is about to strike again.
    if (step.exchange && step.resolution && this.modal) unasked(this.modal);
    if (choice.id === 'showReceipt') this.modal?.querySelector<HTMLElement>('.receipt-answer')?.focus();
  }

  private sound(choice: Choice, step: Step): void {
    const { exchange, resolution } = step;
    if (exchange) {
      for (const at of blowTimes(exchange.blows)) this.app.playSceneCue('hit', at);
      if (exchange.move !== 'wait' && exchange.move !== 'yield') audio.play('scuffle');
    } else if (choice.id === 'showReceipt') audio.play('letter_fold', .62);
    else if (choice.id === 'threaten' && !resolution) audio.play('deny');
    else audio.play('click');
    if (!resolution) return;
    const found = lootSfx(resolution.gained);
    if (found) {
      this.app.playSceneCue(exchange ? 'crate' : 'rummage', exchange ? 200 : 0);
      this.app.playSceneCue(found, 420);
    } else if (units(resolution.lost) > 0) audio.play('rummage');
  }

  private dismiss(): void {
    const resolution = this.resolution;
    this.resolution = null;
    this.exchange = null;
    this.hide();
    audio.play('click');
    if (resolution) this.host.closed(resolution);
  }

  // ───────────────────────────── Views ─────────────────────────────

  private render(reaction: Reaction = ''): void {
    const encounter = this.state.encounter;
    const exchange = this.exchange?.blows ? 'hit' : this.exchange?.opening ? 'opening' : '';
    if (this.resolution) return this.mount(this.resolution.who, this.resultView(this.resolution), exchange || resultReaction(this.resolution.outcome));
    if (!encounter) return this.hide();
    if (encounter.kind === 'dispute') {
      if (encounter.stage === 'game') {
        // The table keeps its own animation: it is built once and left alone.
        if (!this.board) this.mount(encounter.rival, this.gameView(encounter), '', null);
        return;
      }
      if (encounter.stage === 'price') {
        this.mount(encounter.rival, this.appraisalView(encounter), '', null);
        this.modal?.querySelector<HTMLButtonElement>('button')?.focus();
        return;
      }
      if (encounter.stage === 'fight') return this.mount(encounter.rival, this.fightView(encounter.rival, encounter.fight, 'dispute'), exchange || reaction);
      return this.mount(encounter.rival, this.disputeView(encounter), reaction);
    }
    if (encounter.stage === 'fight') return this.mount(encounter.group, this.fightView(encounter.group, encounter.fight, 'ambush'), exchange || reaction);
    const summary = this.returnSummary();
    const body = this.payment ? this.payView(encounter, this.payment, summary) : this.ambushView(encounter);
    return this.mount(encounter.group, body, reaction, summary);
  }

  private mount(who: RivalId | GroupId, body: readonly (HTMLElement | null)[], reaction: Reaction, summary: HTMLElement | null = this.returnSummary()): void {
    const layout = summary ? 'side' : 'wide';
    const opening = !this.modal;
    const encounter = this.state.encounter;
    const guarded = who === 'camper' && (encounter?.stage === 'refused' || acquaintance(this.state, 'camper').standing === 'grudge');
    const portrait = meetingFigure(who, this.state, this.arrival, guarded);
    this.actors.enter(portrait, who, this.state, this.arrival, guarded, this.resolution);
    let illustration: HTMLElement = portrait;
    if (who === 'camper' && encounter?.kind === 'dispute' && (encounter.stage === 'open' || encounter.stage === 'refused')) {
      const standing = guarded ? 'grudge' : acquaintance(this.state, 'camper').standing;
      if (!this.pocket || this.pocket.standing !== standing) {
        this.pocket?.pause();
        this.pocket = new CamperPocket(standing, this.state.flags['camper:pocketDay'] === this.state.day, () => {
          const state = this.state;
          this.app.state = { ...state, flags: { ...state.flags, 'camper:pocketDay': state.day } };
          this.app.save();
        });
      }
      illustration = el('div', { class: 'camper-study' }, [portrait, this.pocket.figure]);
    } else if (who === 'camper' && this.pocket && this.resolution?.outcome === 'traded') {
      // The deal can be taken immediately. His hands finish their gesture on the receipt.
      illustration = el('div', { class: 'camper-study' }, [portrait, this.pocket.figure]);
    }
    // Keep the speaker and the replies in separate columns on a PC. The
    // same text and actions flow in reading order on a narrow display.
    const offers = body.findIndex(item => item?.classList.contains('choices'));
    const content = offers < 0 ? body : [
      el('div', { class: 'meeting-words' }, body.slice(0, offers)),
      body[offers],
      ...body.slice(offers + 1),
    ];
    const card = el('div', { class: `card dialogue encounter met ${layout}`, data: {
      motion: opening ? 'enter' : reaction, speaker: who, outcome: this.resolution?.outcome ?? '',
    } }, [
      this.arrival?.kind === 'ambush' ? roadGesture(this.arrival.group, ROAD_PLATE[this.arrival.group]) : null,
      layout === 'side' ? illustration : null,
      summary, el('div', { class: 'body' }, content),
    ]);
    if (reaction === 'hit') card.style.setProperty('--blows', String(this.exchange?.blows ?? 1));
    card.tabIndex = -1;
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', card.querySelector('h2')?.textContent ?? nameOf(who));
    card.addEventListener('keydown', event => {
      if (event.code !== 'Tab') return;
      const buttons = card.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
      const first = buttons[0], last = buttons[buttons.length - 1];
      const active = document.activeElement;
      if (event.shiftKey ? active === first || active === card : active === last) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    });
    if (this.pocket && !card.contains(this.pocket.figure)) this.pocket.pause();
    // Lived as the scenes of the house are (scenes/met.css): the place stays the screen, they stand in it, the story is at its foot.
    const modal = el('div', { class: 'modal met meeting' }, [card]);
    if (opening) {
      this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      this.backgroundWasInert = this.background.inert;
      this.background.inert = true;
    }
    const former = this.modal, last = former?.querySelector<HTMLElement>('.card') ?? null;
    // Its game takes the whole place, and gives it back: they do not stand anywhere meanwhile.
    const stays = !!last && last.classList.contains(layout);
    const from = last && stays ? standing(last) : null;
    if (former && !stays) putAway(former);
    else former?.remove();
    this.modal = modal;
    this.parent.append(modal);
    if (from) carryOn(from, card);
    else if (former) comeIn(modal);
    if (reaction === 'hit') knockPlace(this.app.canvas, this.exchange?.blows ?? 1);
    this.markOffer();
    this.linkChoices(card);
    (this.resolution ? card.querySelector('button') ?? card : card).focus({ preventScroll: true });
  }

  /** Short screens can hide entire rows of options below the greeting.
   * Offer a shortcut only when the panel actually scrolls. */
  private linkChoices(card: HTMLElement): void {
    this.choiceSize?.disconnect();
    const choices = card.querySelector<HTMLElement>('.choices');
    const heading = card.querySelector('h2');
    const story = choices?.parentElement;
    if (!choices || !heading || !story) return;
    const replies = [...choices.querySelectorAll<HTMLButtonElement>('.choice')];
    card.querySelector('.meeting-later')?.setAttribute('aria-keyshortcuts', 'Escape');
    replies.forEach((button, index) => {
      if (!button.classList.contains('blocked')) button.setAttribute('aria-keyshortcuts', String(index + 1));
    });
    // Keep combat outcomes beside each move. For a negotiation show only
    // the selected explanation on desktop, with fixed space for two lines.
    const tip = el('div', { class: 'reply-tip' });
    tip.setAttribute('aria-hidden', 'true');
    if (choices.querySelector('.when')) choices.after(tip);
    // Keep the original estimate visible until a player examines a choice.
    // No action is committed by hovering or tabbing between replies.
    const clock = card.querySelector<HTMLElement>('.meeting-time b');
    if (clock) {
      const original = clock.textContent;
      const preview = (button: HTMLElement | null, slid = false) => {
        card.dataset.reply = button && !button.classList.contains('blocked') ? button.dataset.choice ?? '' : '';
        // The answer just given has put the next card under a pointer at rest: nobody is choosing yet, and they play what it says.
        this.actors.holdStill(!!card.dataset.reply && !slid);
        tip.textContent = button?.querySelector('.what > small')?.textContent ?? '';
        const forecast = button?.querySelector('.choice-return');
        clock.textContent = forecast?.textContent ?? original;
        clock.classList.toggle('late', !!forecast?.classList.contains('late'));
        clock.classList.toggle('preview', !!forecast);
      };
      for (const row of card.querySelectorAll<HTMLElement>('[data-choice]')) {
        row.addEventListener('pointerenter', event => preview(row, this.app.restsAt(event)));
        row.addEventListener('pointerleave', () => preview(card.querySelector('[data-choice]:focus-visible')));
        row.addEventListener('focus', () => preview(row));
        row.addEventListener('blur', () => preview(card.querySelector('[data-choice]:hover')));
      }
    }
    const jump = el('button', {
      class: 'meeting-jump',
      text: choices.childElementCount + line(' choix ↓', ' choices ↓'),
      onClick: () => {
        // The sheet is drawn at the scale of the stage, and scrolls in pixels counted before it.
        const { top, height } = story.getBoundingClientRect();
        story.scrollTop += (choices.getBoundingClientRect().top - top) * story.offsetHeight / height - 4;
        choices.querySelector('button')?.focus({ preventScroll: true });
      },
    });
    this.choiceSize = new ResizeObserver(() => {
      // Measure without the shortcut, so it cannot cause its own overflow.
      jump.remove();
      if (story.scrollHeight > story.clientHeight + 1) heading.append(jump);
    });
    this.choiceSize.observe(story);
    this.choiceSize.observe(choices);
  }

  // On the road the drive has already been paid. On site spareHours
  // reserves it. A fight is charged only when the exchange ends.
  private returnSummary(): HTMLElement {
    const state = this.state;
    const pending = state.encounter?.stage === 'fight' ? fightHours(state.encounter.fight.blows) : 0;
    const remaining = Math.max(0, spareHours(state) - pending);
    const target = state.outing?.yardMinutes;
    const summary = el('div', { class: 'meeting-return' }, [
      el('div', { class: 'meeting-time' }, [
        el('b', { text: line('Retour ', 'Home ') + clockLabel(remaining) }),
        target === undefined ? null : el('span', {
          class: daylightMinutes(remaining) < target ? 'late' : '',
          text: line('Objectif ', 'Target ') + clockLabel(target / 60),
        }),
      ]),
      this.deliveryLine(),
    ]);
    return summary;
  }

  private deliveryLine(): HTMLElement {
    const moped = epicFlag(this.state, 'loaded');
    const label = this.payment
      ? moped ? line('Après paiement · mob à bord', 'After payment · moped aboard') : line('Après paiement', 'After payment')
      : moped ? S().encounter.arrival.withMoped : S().loc.trunk;
    const cargo = inventoryBar(deliveryAfterPayment(this.state, this.payment ?? {}), this.state.outing?.shells || undefined);
    const delivery = el('div', { class: 'meeting-cargo' }, [el('span', { text: label }), cargo]);
    delivery.setAttribute('role', 'status');
    return delivery;
  }

  private timeLabel(choice: Choice): string {
    const s = S().encounter;
    if (choice.maxHours <= 0) return s.free;
    return choice.hours === choice.maxHours ? durationLabel(choice.hours) : fmt(s.upTo, { duration: durationLabel(choice.maxHours) });
  }

  private blockedLine(choice: Choice): HTMLElement | null {
    const s = S().encounter;
    const blocked = choice.blocked;
    if (!blocked) return null;
    if (blocked.code === 'cannot_pay') return el('span', { class: 'why' }, [s.blocked.cannot_pay, ' ', costLine(blocked.missing)]);
    return el('span', { class: 'why', text: fmt(this.state.where === 'road' ? s.blocked.no_time_road : s.blocked.no_time, { duration: durationLabel(blocked.needed) }) });
  }

  /** One way out, with everything it costs and brings written on it. */
  private choiceButton(index: number, choice: Choice, label: string, hint: string, extra: readonly (HTMLElement | null)[] = []): HTMLElement {
    const s = S().encounter;
    const deal: (HTMLElement | string)[] = [];
    if (choice.gives) deal.push(el('span', { class: 'deal give' }, [el('span', { class: 'deal-label', text: s.gives }), costLine(choice.gives, undefined, '−')]));
    if (choice.gains) deal.push(el('span', { class: 'deal gain' }, [el('span', { class: 'deal-label', text: s.yours }), costLine(choice.gains, undefined, '+')]));
    deal.push(...choiceDetails(this.state, choice));
    const run = (): void => this.choose(choice);
    this.keys[index] = run;
    const remaining = Math.max(0, spareHours(this.state) - choice.maxHours);
    const target = this.state.outing?.yardMinutes;
    const late = target !== undefined && daylightMinutes(remaining) < target;
    const forecast = !choice.blocked && choice.maxHours > 0 ? el('small', {
      class: 'choice-return' + (late ? ' late' : ''),
      text: (choice.hours === choice.maxHours ? line('Retour ', 'Home ') : line('Au plus tard ', 'By ')) + clockLabel(remaining),
    }) : null;
    const button = el('button', { class: `choice ${choice.blocked ? 'blocked' : ''}`, data: { choice: choice.id }, onClick: run }, [
      el('span', { class: 'key', text: String(index + 1) }),
      el('span', { class: 'what' }, [el('b', { text: label }), el('small', { text: hint }), deal.length ? el('span', { class: 'choice-deals' }, deal) : null, ...extra, this.blockedLine(choice)]),
      el('span', { class: 'when', text: this.timeLabel(choice) }, [forecast]),
    ]);
    if (choice.blocked) button.setAttribute('aria-disabled', 'true');
    return button;
  }

  private disputeView(dispute: Dispute): (HTMLElement | null)[] {
    const { encounter: s, springReceipt } = S();
    const lines = s.rival[dispute.rival];
    const spotNames = S().spot[dispute.location] as Readonly<Record<string, string>>;
    const spotKey = LOCATIONS[dispute.location].spots[dispute.spot]?.key ?? '';
    const refused = dispute.stage === 'refused';
    this.keys = [];
    const choices = choicesOf(this.state);
    const receipt = choices.find((choice) => choice.id === 'showReceipt');
    const buttons = choices.filter((choice) => choice !== receipt).map((choice, index) => {
      const text = choice.id === 'concede' && refused ? s.choice.backDown : s.choice[choice.id as keyof typeof s.choice];
      return this.choiceButton(index, choice, text.label, text.hint);
    });
    const later = this.host.later;
    const answer = !refused && dispute.receiptAnswered ? el('p', { class: 'note receipt-answer', text: springReceipt.answer }) : null;
    if (answer) answer.tabIndex = -1;
    return [
      el('h2', { text: lines.name }),
      el('p', { text: refused ? lines.refused : lines.greeting[greetingOf(acquaintance(this.state, dispute.rival))] }),
      el('p', { class: 'stake' }, [el('b', { text: `${s.lot} · ${spotNames[spotKey] ?? spotKey}` }), costLine(dispute.lot)]),
      refused ? el('p', { class: 'memory', text: fmt(s.standing.grudge, { name: lines.name }) }) : el('p', { class: 'note', text: dispute.yields ? lines.cue.nervous : lines.cue.firm }),
      receipt ? el('p', { class: 'note', text: springReceipt.clue }) : null,
      answer,
      el('div', { class: 'choices' }, buttons),
      !refused && (later || receipt)
        ? el('div', { class: 'actions' }, [
            receipt ? el('button', { class: 'btn btn-primary', text: springReceipt.show, data: { choice: receipt.id }, onClick: () => this.choose(receipt) }) : null,
            later ? el('button', {
              class: 'btn meeting-later',
              text: s.later,
              onClick: () => {
                audio.play('click');
                this.hide();
                later();
              },
            }) : null,
          ])
        : null,
    ];
  }

  private ambushView(ambush: Ambush): (HTMLElement | null)[] {
    const s = S().encounter;
    const lines = s.group[ambush.group];
    const everything = ambush.accepts.length === RESOURCE_IDS.length;
    const member = ambush.member ? lines.member[ambush.memberStanding === 'stranger' ? 'known' : ambush.memberStanding] : null;
    this.keys = [];
    const buttons = choicesOf(this.state).map((choice, index) => {
      switch (choice.id) {
        case 'favor':
          return this.choiceButton(index, choice, s.choice.waved.label, fmt(s.choice.waved.hint, { name: ambush.member ? nameOf(ambush.member) : '' }));
        case 'pay':
          return this.choiceButton(index, choice, s.choice.pay.label, fmt(s.choice.pay.hint, { n: ambush.toll }));
        case 'bargain':
          return this.choiceButton(index, choice, s.choice.bargain.label, lines.need);
        case 'detour':
          return this.choiceButton(index, choice, s.choice.detour.label, lines.detour);
        default:
          return this.choiceButton(index, choice, s.choice.defend.label, s.choice.defend.hint);
      }
    });
    return [
      el('h2', { text: lines.name }),
      el('p', { text: lines.greeting }),
      el('p', { class: 'stake' }, [
        el('b', { text: fmt(s.road.toll, { n: ambush.toll }) }),
        everything ? null : el('span', { class: 'cost' }, [`${s.road.accepts} `, ...ambush.accepts.map((id) => resourceChip(id, ''))]),
      ]),
      member ? el('p', { class: 'note', text: member }) : null,
      el('div', { class: 'choices' }, buttons),
    ];
  }

  private cancelPayment(): void {
    audio.play('click');
    this.payment = null;
    this.render();
    this.modal?.querySelector<HTMLButtonElement>('[data-choice="pay"]')?.focus();
  }

  /** The clipboard is a second view of the current draft. The group only
   * ticks it off for good when payment has been accepted. */
  private markOffer(): void {
    if (!this.payment) return;
    const offered = units(this.payment);
    this.modal?.querySelectorAll('.toll-mark').forEach((mark, i) => mark.classList.toggle('missing', i >= offered));
  }

  private payView(ambush: Ambush, payment: Record<ResourceId, number>, summary: HTMLElement): (HTMLElement | null)[] {
    const s = S().encounter;
    const trunk = this.state.outing?.trunk;
    if (!trunk) return [];
    const tally = el('span', { class: 'tally' });
    const items = el('span', { class: 'pay-items' });
    // The last payment row can be off screen in landscape. Keep every
    // selected item next to the count, including after an automatic swap.
    const stake = el('p', { class: 'stake pay-stake' }, [el('b', { text: s.pay.title }), tally, items]);
    stake.setAttribute('role', 'status');
    const confirm = el('button', { class: 'btn btn-primary', text: s.pay.confirm, onClick: () => {
      if (units(payment) !== ambush.toll) return;
      const step = this.apply({ type: 'pay', payment });
      if (!step) return;
      this.payment = null;
      this.resolution = step.resolution;
      audio.play('rummage');
      this.render();
    } });
    // Changing the proposed offer must not rebuild the dialog, move the
    // scroll position, or spend anything before the player confirms.
    const rows = RESOURCE_IDS.filter(id => trunk[id] > 0).map(id => {
      const accepted = ambush.accepts.includes(id);
      const adjust = (by: -1 | 1) => {
        const button = el('button', {
          class: 'btn step', text: by === -1 ? '−' : '+', data: { payAdjust: `${id}:${by}` },
          onClick: () => {
            payment[id] += by;
            audio.play('click');
            refresh(true);
            if (button.disabled) (by === -1 ? more : less).focus({ preventScroll: true });
          },
        });
        button.setAttribute('aria-label', (by === -1 ? line('Retirer ', 'Remove ') : line('Ajouter ', 'Add ')) + S().res[id]);
        return button;
      };
      const less = adjust(-1), more = adjust(1);
      const count = el('span', { class: 'count' });
      const row = el('div', { class: `pay-row ${accepted ? '' : 'refused'}` }, [
        resourceChip(id, trunk[id]), el('span', { class: 'name', text: S().res[id] }),
        ...(accepted ? [less, count, more] : [el('span', { class: 'pay-refused', text: line('Refusé', 'Not accepted') })]),
      ]);
      return { id, row, count, less, more };
    });
    const work = paymentWork(this.state, ambush, payment, () => refresh());
    if (work) summary.append(work.element);
    const refresh = (manual = false) => {
      work?.update(manual);
      if (summary.isConnected) this.markOffer();
      summary.querySelector('.meeting-cargo')?.replaceChildren(...this.deliveryLine().childNodes);
      const picked = units(payment);
      tally.textContent = fmt(s.pay.count, { n: picked, total: ambush.toll });
      items.replaceChildren(...RESOURCE_IDS.filter(id => payment[id]).map(id => resourceChip(id, payment[id])));
      confirm.disabled = picked !== ambush.toll;
      for (const { id, count, less, more } of rows) {
        count.textContent = String(payment[id]);
        less.disabled = payment[id] <= 0;
        more.disabled = payment[id] >= trunk[id] || picked >= ambush.toll;
      }
    };
    refresh();
    this.keys = [];
    return [
      el('h2', { text: s.group[ambush.group].name }),
      stake,
      el('div', { class: 'pay' }, rows.map(({ row }) => row)),
      el('div', { class: 'actions' }, [
        el('button', { class: 'btn', text: s.pay.back, onClick: () => this.cancelPayment() }),
        confirm,
      ]),
    ];
  }

  private moveHint(move: MovePreview, fight: Fight, kind: Encounter['kind']): string {
    const s = S().encounter.move;
    const blowDuration = durationLabel(ENCOUNTER.hours.blow * move.blows);
    if (move.move === 'yield') return kind === 'dispute' ? s.yieldDispute : s.yieldAmbush;
    if (move.wins) return move.blows > 0 ? fmt(s.winsBlows, { n: move.blows, duration: blowDuration }) : s.wins;
    if (move.opening) return fmt(s.opening, { duration: blowDuration });
    if (move.splits) return kind === 'dispute' ? s.splitDispute : s.splitAmbush;
    return fmt(s.wait, { n: ENCOUNTER.exchanges - fight.exchange - 1 });
  }

  private fightView(who: RivalId | GroupId, fight: Fight, kind: Encounter['kind']): (HTMLElement | null)[] {
    const s = S().encounter;
    const encounter = this.state.encounter;
    // Someone the player knows saw them square up to the group: said once, as it happens.
    const witness =
      encounter?.kind === 'ambush' && encounter.member && encounter.memberStanding !== 'grudge' && fight.exchange === 0 ? fmt(s.standing.grudge, { name: nameOf(encounter.member) }) : null;
    const stances = isRival(who) ? s.rival[who].stance : s.group[who].stance;
    const labels = s.move[kind];
    const last = this.exchange;
    const feedback = !last ? null : last.blows > 0 ? fmt(s.fight.hit, { n: last.blows }) : last.opening ? s.fight.opening : s.fight.nothing;
    this.keys = [];
    const buttons = choicesOf(this.state).map((choice, index) => {
      const move = choice.move;
      const run = (): void => this.choose(choice);
      this.keys[index] = run;
      return el('button', { class: `choice ${move?.move === 'yield' ? 'quiet' : ''}`, data: { choice: choice.id }, onClick: run }, [
        el('span', { class: 'key', text: String(index + 1) }),
        el('span', { class: 'what' }, [el('b', { text: move ? labels[move.move] : '' }), el('small', { text: move ? this.moveHint(move, fight, kind) : '' })]),
      ]);
    });
    return [
      el('h2', { text: nameOf(who) }),
      el('p', { class: 'tally' }, [
        fmt(s.fight.exchange, { i: fight.exchange + 1, n: ENCOUNTER.exchanges }),
        ' · ',
        fmt(s.fight.blows, { n: fight.blows }),
        ' · ',
        fmt(s.fight.spent, { duration: durationLabel(fightHours(fight.blows)) }),
      ]),
      feedback ? el('p', { class: 'note', text: feedback }) : null,
      witness ? el('p', { class: 'memory', text: witness }) : null,
      el('p', { class: 'stance', text: stances[stanceOf(fight)] }),
      el('div', { class: 'choices' }, buttons),
    ];
  }

  private appraisalView(dispute: Dispute): HTMLElement[] {
    const s = S().encounter;
    const round = radioAppraisal(this.state, dispute);
    const art = assetUrl('plate_appraisal_radio');
    this.keys = [];
    const buttons = round.bids.map((francs, index) => {
      const choose = (): void => {
        const result = this.apply({ type: 'estimate', francs });
        if (!result?.resolution) return;
        this.resolution = result.resolution;
        audio.play(result.resolution.outcome === 'game_won' ? 'loot' : 'tin');
        this.render();
      };
      this.keys[index] = choose;
      const label = fmt(s.appraisal.francs, { n: francs });
      const button = el('button', { class: 'btn', onClick: choose }, [
        el('kbd', { text: String(index + 1) }),
        label,
      ]);
      button.setAttribute('aria-label', label);
      return button;
    });
    return [
      el('div', { class: 'appraisal-table' }, [
        el('div', { class: 'appraisal-radio', style: art ? { backgroundImage: `url("${art}")` } : {} }),
        el('section', { class: 'appraisal-form' }, [
          el('h2', { text: s.appraisal.title }),
          el('p', { text: s.appraisal.rules }),
          el('div', { class: 'appraisal-tags' }, [
            el('span', { text: s.appraisal.sticker }, [el('b', { text: fmt(s.appraisal.francs, { n: round.sticker }) })]),
            el('span', { text: s.appraisal.markdown }, [el('b', { text: `− ${fmt(s.appraisal.francs, { n: round.markdown })}` })]),
          ]),
          el('p', { class: 'stake' }, [el('b', { text: s.lot }), costLine(dispute.lot)]),
          el('div', { class: 'appraisal-bids' }, buttons),
        ]),
      ]),
    ];
  }

  private gameView(dispute: Dispute): (HTMLElement | null)[] {
    const s = S().encounter;
    const name = s.rival[dispute.rival].name;
    const status = el('p', { class: 'note', text: fmt(s.game.theirTurn, { name }) });
    const score = el('p', { class: 'tally' });
    const button = el('button', { class: 'btn btn-primary', disabled: true, onClick: () => this.board?.throw() }, [s.game.throw, el('small', { text: s.game.throwKey })]);

    /** The final throw closes the encounter in the core; the card waits for the washer to land. */
    let ending: Resolution | null = null;
    const refreshScore = (theirs: number, yours: number, round: number): void => {
      score.textContent = `${fmt(s.game.round, { i: round + 1, n: ENCOUNTER.throws })} · ${name} ${theirs} — ${s.game.you} ${yours}`;
    };
    const landed = { theirs: dispute.game.yours.length, yours: dispute.game.yours.length };
    const yours = [...dispute.game.yours];
    const totals = (): [number, number] => [washerTotal(dispute.game.theirs.slice(0, landed.theirs)), washerTotal(yours.slice(0, landed.yours))];

    const board = new WashersBoard(
      dispute.game.theirs,
      dispute.game.yours,
      {
        onThrow: (position) => {
          button.disabled = true;
          yours.push(position);
          const step = this.apply({ type: 'throw', aim: position });
          if (step?.resolution) ending = step.resolution;
        },
        onLanded: (side: Side, landing: Landing) => {
          landed[side]++;
          if (landing === 'off') audio.play('washer', .45, .84);
          else audio.play(landing === 'tin' ? 'tin' : 'washer');
          status.textContent = s.game.scored[landing];
          refreshScore(...totals(), board.roundIndex);
        },
        onTurn: (side) => {
          status.textContent = side === 'theirs' ? fmt(s.game.theirTurn, { name }) : s.game.yourTurn;
          button.disabled = side !== 'yours';
          refreshScore(...totals(), board.roundIndex);
        },
        onOver: () => {
          this.board = null;
          this.resolution = ending;
          if (ending) {
            const found = lootSfx(ending.gained);
            if (found) audio.play(found);
          }
          this.render();
          if (this.modal) unasked(this.modal);
        },
      },
      this.app.pixelRatio,
    );
    this.board = board;
    refreshScore(...totals(), board.roundIndex);
    this.keys = [];
    return [
      el('h2', { text: s.game.title }),
      el('p', { text: s.game.rules }),
      score,
      el('div', { class: 'washers hit', onClick: () => board.throw() }, [board.canvas]),
      el('div', { class: 'actions' }, [status, el('span', { class: 'grow' }), button]),
    ];
  }

  private resultView(resolution: Resolution): (HTMLElement | null)[] {
    const s = S().encounter;
    const who = resolution.who;
    const name = nameOf(who);
    const text = isRival(who)
      ? (s.rival[who].result as Readonly<Record<string, string>>)[resolution.outcome]
      : (s.group[who].result as Readonly<Record<string, string>>)[resolution.outcome];
    const memory = memoryLine(resolution.standing);
    const row = (label: string, cost: Cost, transfer: 'gained' | 'lost' | 'kept'): HTMLElement | null => {
      if (units(cost) <= 0) return null;
      const sign = transfer === 'gained' ? '+' : transfer === 'lost' ? '−' : '';
      return el('p', { class: 'stake', data: { transfer } }, [el('b', { text: label }), costLine(cost, undefined, sign)]);
    };
    const close = (): void => this.dismiss();
    this.keys = [close];
    return [
      el('h2', { text: s.outcome[resolution.outcome] }),
      resolution.appraisal ? el('p', { text: fmt(s.appraisal.reveal, { ...resolution.appraisal }) }) : text ? el('p', { text }) : null,
      row(s.result.gained, resolution.gained, 'gained'),
      row(s.result.lost, resolution.lost, 'lost'),
      row(fmt(s.result.theirs, { name }), resolution.theirs, 'kept'),
      resolution.hours > 0 ? el('p', { class: 'note', text: fmt(s.result.time, { duration: durationLabel(resolution.hours) }) }) : null,
      memory ? el('p', { class: 'memory', text: memory }) : null,
      el('div', { class: 'actions' }, [el('button', { class: 'btn btn-primary', text: s.ok, onClick: close })]),
    ];
  }
}

// ───────────────────────────── The road home ─────────────────────────────

const ROAD_PLATE: Readonly<Record<GroupId, string>> = { committee: 'plate_roadblock', van: 'plate_van' };

/** The stretch of road the break is stopped on, or about to be. */
export const roadPlate = (state: GameState): string => (state.encounter?.kind === 'ambush' ? ROAD_PLATE[state.encounter.group] : 'plate_return');

/** The break stopped on the way back, the load still in the boot. */
export class AmbushScene implements Scene {
  private hud!: HTMLElement;
  private panel!: EncounterPanel;
  /** Kept from the start: the plate stays up while the result is read, after the encounter is closed. */
  private readonly plate: string;

  constructor(private readonly app: App) {
    this.plate = app.state ? roadPlate(app.state) : 'plate_return';
  }

  private get state(): GameState {
    if (!this.app.state) throw new Error('AmbushScene needs a running game');
    return this.app.state;
  }

  enter(): void {
    audio.setAmbience('day');
    audio.setMusic('day');
    // On compact screens the meeting already carries the time and cargo.
    this.hud = el('div', { class: 'road-ambush place-desktop' });
    const overlay = el('div');
    this.app.ui.append(this.hud, overlay);
    this.panel = new EncounterPanel(this.app, overlay, this.hud, {
      changed: () => this.refresh(),
      closed: () => goHomeStretch(this.app),
    });
    this.refresh();
    if (this.state.encounter) this.panel.show();
    else goHomeStretch(this.app);
  }

  private refresh(): void {
    const s = S();
    const state = this.state;
    const day = fmt(s.day.day, { n: state.day, weekday: s.weekday[weekdayOf(state.day)] });
    this.hud.replaceChildren(
      el('div', { class: 'topbar' }, [
        desktopClock(day, clockLabel(state.hoursLeft), daylightLabel(state.hoursLeft), daylightMeter(state.hoursLeft)),
        el('span', { class: 'place-name', text: s.encounter.road.title }),
        returnCargoBar(state),
      ]),
    );
  }

  update(dt: number): void {
    this.panel.update(dt);
  }

  render(ctx: CanvasRenderingContext2D): void {
    drawPlate(ctx, this.plate, { oneArmed: oneArmed(this.app.state) });
    const dusk = 1 - this.state.hoursLeft / DAY_HOURS;
    ctx.fillStyle = `rgba(40, 30, 90, ${Math.max(0, dusk - 0.55) * 0.5})`;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  }

  onKeyDown(code: string, event: KeyboardEvent): void {
    this.panel.onKeyDown(code, event);
  }
}
