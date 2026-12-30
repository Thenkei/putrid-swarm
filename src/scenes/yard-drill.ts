import { DEVICES, isAuto } from '../core/data/devices';
import { sectorOf } from '../core/map';
import type { DeviceRuntime } from '../core/night';
import { SECTOR_IDS, type GameState, type SectorId } from '../core/types';
import { DRILL_SIZE, DRILL_STEP, YardDrill } from '../core/yard-drill';
import type { Trail } from '../core/yard-forecast';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { fmt, line as L, S } from '../engine/i18n';
import { trapKeyLabels } from '../engine/keys';
import { cameraLabel, cameraKeys, trapKeys, nightSlot } from '../engine/bindings';
import { closeOnAnswer, closeSoftly, type Under } from '../engine/shade';
import { trapCue } from './trap-camera';
import { recentTrap, trapEffect, trapMessage, visibleEffect } from './trap-result';
import { DrillCamera } from './drill-camera';
import { TrapPages, trapPage, TRAPS_PER_PAGE } from './trap-pages';
import './yard-drill.css';

function text(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value;
}

export function drillButton(open: (button: HTMLButtonElement) => void, quick = false) {
  const button = el('button', { class: quick ? 'drill-quick' : 'drill-launch',
    text: quick ? L('Essai', 'Practice') : L('Tester les pièges', 'Test traps'),
    title: L('Essai à blanc, sans dépenser de temps ni de matériaux', 'Practice without spending time or materials'),
    onClick: () => open(button) });
  button.setAttribute('aria-haspopup', 'dialog');
  return button;
}

/** One practice camera. Its only output is an optional path to follow back in the yard. */
export class DrillPanel {
  private run!: YardDrill;
  private camera!: DrillCamera;
  private accumulator = 0;
  private readonly resize = new ResizeObserver(() => this.camera.resize());
  private readonly root = el('dialog', { class: 'yard-drill' });
  private readonly canvas = el('canvas');
  private readonly count = el('b');
  private readonly route = el('span', { class:'drill-route' });
  private readonly sectors = SECTOR_IDS.map((side, i) => {
    const button = el('button', { data: { controls:side }, onClick: () => this.selectControls(side) },
      [el('kbd', { text:cameraLabel(i) }), S().sector[side]]);
    button.setAttribute('aria-keyshortcuts', cameraLabel(i));
    return button;
  });
  private readonly energy = el('span');
  private readonly caption = el('p', { class:'drill-tip' });
  private readonly pages = new TrapPages(page => {
    if (this.run.phase === 'aim') return;
    this.pages.select(this.run.controls, page);
    this.camera.hover = null;
    this.sync();
    this.switches.scrollTo(0,0);
  });
  private readonly switches = el('div', { class:'drill-traps' });
  private readonly buttons = new Map<DeviceRuntime, HTMLButtonElement | HTMLDivElement>();
  private readonly play = el('button', { class:'drill-play', onClick: () => this.toggle() });
  private readonly guide = el('button', { class:'drill-guide', onClick: () => {
    this.run.guided = !this.run.guided;
    if (this.run.phase === 'aim') this.run.play();
    this.sync();
  } });

  constructor(private readonly state: GameState, sector: SectorId, private readonly yard: Under<Trail>, private readonly desktop = false) {
    const title = L('Essai à blanc', 'Practice run');
    const close = el('button', { class: 'drill-close', text: L('Retour à la cour', 'Back to yard'), onClick: () => this.close() });
    const trace = el('button', { class: 'drill-trace', text: desktop ? L('Voir la porte', 'View door') : L('Voir le trajet', 'Show route'),
      onClick: () => this.close(this.run.trail) });
    const tabs = SECTOR_IDS.map(side => el('button', {
      text: S().sector[side], data:{ side }, onClick: () => {
        if (side === this.run.sector) return;
        audio.play('camera');
        this.reset(side);
        this.play.focus({ preventScroll:true });
      },
    }));
    this.root.setAttribute('aria-label', title);
    this.caption.setAttribute('role','status');
    this.root.append(
      el('header', {}, [
        el('div', { class:'drill-title' }, [el('h2', { text:title }), el('span', { text:L('Temps et stock intacts', 'No time or supplies spent') })]),
        el('div', { class:'drill-hedges' }, [el('span', { text:L('Départ', 'Start from') }), ...tabs]),
        close,
      ]),
      el('section', { class:'drill-screen' }, [
        el('div', { class:'drill-glass' }, [this.canvas]),
        el('div', { class:'drill-meter' }, [this.count, this.route, this.energy]),
        this.caption,
      ]),
      el('section', { class:'drill-keys' }, [
        el('div', { class:'drill-controls' }, [
          el('span', { text:L('Commandes de nuit', 'Night controls') }), this.pages.root,
        ]),
        el('div', { class:'drill-sectors' }, this.sectors),
        this.switches, this.guide, el('footer', {}, [trace, this.play]),
      ]),
    );
    this.canvas.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return;
      this.highlight(this.camera.pick(e));
    });
    this.canvas.addEventListener('pointerleave', () => this.highlight(null));
    this.canvas.addEventListener('click', event => {
      const id = this.camera.pick(event);
      if (id !== null) this.fire(id);
    });
    this.root.addEventListener('cancel', event => { event.preventDefault(); this.close(); });
    document.body.append(this.root);
    this.reset(sector);
    this.root.showModal();
    this.resize.observe(this.canvas);
    this.play.focus();
  }

  onKeyDown(event: KeyboardEvent) {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const { controls, manual } = this.run;
    const side = SECTOR_IDS[nightSlot(cameraKeys, event)];
    if (side) {
      event.preventDefault();
      this.selectControls(side);
      return;
    }
    if (this.pages.keyDown(event, controls, manual.length)) return;
    const slot = nightSlot(trapKeys, event);
    if (slot < 0) return;
    const trap = this.pages.visible(controls, manual)[slot];
    if (trap) this.fire(trap.id);
    else this.sync();
  }

  dispose() {
    this.resize.disconnect();
    this.root.close();
    this.root.remove();
  }

  private close(path?: Trail) {
    const gone = () => {
      this.dispose();
      this.yard.gone();
    };
    if (path) closeOnAnswer(this.root, () => this.yard.decided(path), gone);
    else closeSoftly(this.root, gone);
  }

  private reset(sector: SectorId) {
    const guided = this.run?.guided ?? true;
    const run = this.run = new YardDrill(this.state.yard, sector);
    run.guided = guided;
    this.accumulator = 0;
    // Start with an actionable page, then remember each side's page until the next run.
    for (const side of SECTOR_IDS) {
      const first = run.sim.manualDevicesIn(side).findIndex(d => run.onRoute.has(d.id));
      this.pages.select(side, first < 0 ? 0 : trapPage(first));
    }
    this.camera = new DrillCamera(this.canvas, this.state, run, this.pages);
    this.root.querySelectorAll<HTMLElement>('[data-side]').forEach(button =>
      button.setAttribute('aria-pressed', String(button.dataset.side === sector)));
    const door = run.path.doors[0] ?? sector;
    text(this.route, door === sector ? L('Porte visée · ', 'Target door · ') + S().sector[door]
      : S().sector[sector] + ' → ' + S().sector[door]);
    this.showControls();
    if (this.root.open) this.camera.resize();
    this.sync();
  }

  private selectControls(side: SectorId) {
    if (this.run.aim !== null || this.run.controls === side) return;
    this.run.selectControls(side);
    this.sync();
  }

  private showControls() {
    const run = this.run;
    this.root.dataset.controls = run.controls;
    this.camera.hover = null;
    this.canvas.style.cursor = '';
    this.buttons.clear();
    this.switches.replaceChildren();
    this.switches.scrollTop = 0;
    for (const device of run.manual) {
      const button = el('button', { data: { trap:String(device.id) }, onClick: () => this.fire(device.id) }, [
        el('kbd'), el('span', { text:S().device[device.type].name }), el('small'),
      ]);
      button.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') this.highlight(device.id); });
      button.addEventListener('pointerleave', () => this.highlight(null));
      button.addEventListener('focus', () => this.highlight(device.id));
      button.addEventListener('blur', () => this.highlight(null));
      this.switches.append(button);
      this.buttons.set(device, button);
    }
    for (const device of run.sim.devices) {
      if (!isAuto(device.type) || sectorOf(device.x, device.y) !== run.controls) continue;
      const row = el('div', { class:'drill-auto', data:{ trap:String(device.id) } }, [
        el('em', { text:S().day.tagAuto }), el('span', { text:S().device[device.type].name }), el('small'),
      ]);
      this.switches.append(row);
      this.buttons.set(device, row);
    }
    if (!this.buttons.size) this.switches.append(el('span', { text:L('Aucun piège de ce côté.', 'No traps on this side.') }));
  }

  private highlight(id: number | null) {
    if (this.camera.hover === id) return;
    this.camera.hover = id;
    this.canvas.style.cursor = id !== null ? 'pointer' : '';
    this.camera.paint();
  }

  private fire(id: number) {
    const device = this.run.sim.device(id);
    if (!device || (this.run.aim !== null && this.run.aim !== id)) return;
    const side = sectorOf(device.x, device.y);
    const slot = this.run.sim.manualDevicesIn(side).indexOf(device);
    if (slot < 0) return;
    // A click on a painted trap also finds its night key, even while paused.
    this.run.selectControls(side);
    this.pages.select(side, trapPage(slot));
    if (this.run.fire(id)) this.play.focus({ preventScroll: true });
    this.sync();
  }

  pause() {
    this.run.pause();
    this.sync();
  }

  private toggle() {
    if (this.run.finished) this.reset(this.run.sector);
    if (this.run.phase === 'running') this.run.pause();
    else this.run.play();
    this.sync();
  }

  private hint() {
    const run = this.run;
    switch (run.phase) {
      case 'ready': return run.path.cover
        ? fmt(L('{n} {n:piège|pièges} à portée · Arrêtez les trois villageois avant la porte.',
          '{n} {n:trap|traps} in range · Stop all three villagers before the door.'), { n:run.path.cover })
        : this.desktop ? L('Aucun piège à portée. Renforcez cette porte.', 'No traps in range. Reinforce this door.')
        : L('Aucun piège à portée. « Voir le trajet » permet de préparer cette défense dans la cour.',
          'No traps in range. Choose “Show route” to defend this approach in the yard.');
      case 'paused': return L('Essai en pause.', 'Practice paused.');
      case 'aim': {
        const slot = run.manual.findIndex(d => d.id === run.aim) % TRAPS_PER_PAGE;
        return S().sector[run.controls] + ' · ' + fmt(L('Appuyez sur {key} ou cliquez sur le rondin !',
          'Press {key} or click the log!'), { key:trapKeyLabels()[slot]! });
      }
      case 'clear': return L('Porte intacte. Essayez une autre haie.', 'Door intact. Try another hedge.');
      case 'timeout': return L('Il reste des villageois dans la cour.', 'Time is up. Villagers are still in the yard.');
      case 'reached': return S().sector[run.door!] + L(' · Porte atteinte. ', ' · Door reached. ') + (run.missed
        ? L('Rondin lâché à vide. Attendez le jaune.', 'The log missed. Wait for yellow.')
        : L('Renforcez ce trajet.', 'Reinforce this route.'));
      case 'running': {
        const result = recentTrap(run.sim.devices, run.sim.time);
        if (result) return S().sector[sectorOf(result.x, result.y)] + ' · ' + trapMessage(result, run.sim.time);
        if (run.missed && run.sim.devices.some(d => d.type === 'log' && d.state === 'rearming'))
          return L('Le rondin est passé à vide. Il doit se réarmer.', 'The log missed. It has to reset.');
        if (run.sim.devices.some(d => d.type === 'log' && run.onRoute.has(d.id) && d.state === 'armed'))
          return L('Attendez le signal jaune du rondin.', 'Wait for the yellow log cue.');
        if (run.sim.devices.some(d => isAuto(d.type) && run.onRoute.has(d.id)))
          return L('Les pieux et filets se déclenchent seuls.', 'Stakes and nets fire automatically.');
        return L('Observez par où ils arrivent.', 'Watch where they come from.');
      }
    }
  }

  private sync() {
    const run = this.run, sim = run.sim;
    const { controls, manual } = run;
    if (this.root.dataset.controls !== controls) this.showControls();
    const aiming = run.aim !== null;
    if (aiming) this.pages.select(controls, trapPage(manual.findIndex(d => d.id === run.aim)));
    this.pages.sync(sim, controls, manual, run.phase === 'running', aiming);
    const page = this.pages.current(controls, manual.length);
    this.guide.hidden = !run.hasLog;
    for (const [i, side] of SECTOR_IDS.entries()) {
      const button = this.sectors[i]!;
      const selected = side === controls;
      const cue = !selected && run.phase === 'running' && sim.manualDevicesIn(side).some(d => sim.opportunity(d.id).now);
      if (button.disabled !== aiming) button.disabled = aiming;
      if (button.getAttribute('aria-pressed') !== String(selected)) button.setAttribute('aria-pressed', String(selected));
      button.classList.toggle('cue', cue);
    }
    this.root.dataset.phase = run.phase;
    this.root.dataset.sector = run.sector;
    text(this.count, L('Arrêtés ', 'Stopped ') + run.stopped + ' / ' + DRILL_SIZE);
    text(this.energy, fmt(S().night.energy, { p: Math.round(sim.energy) }));
    text(this.caption, this.hint());
    text(this.play, run.finished ? L('Refaire', 'Retry') : run.phase === 'ready' ? L('Lancer', 'Start')
      : run.phase === 'running' ? 'Pause' : run.phase === 'aim' ? L('Laisser passer', 'Let pass') : L('Reprendre', 'Resume'));
    this.guide.setAttribute('aria-pressed', String(run.guided));
    text(this.guide, L('Pause au rondin', 'Pause at log') + ' · ' + (run.guided ? S().title.onFeminine : S().title.offFeminine));
    const labels = trapKeyLabels();
    const results = run.finished ? sim.report().traps : null;
    let slot = 0;
    for (const [device, button] of this.buttons) {
      const { state, id } = device;
      const available = state === 'armed' && sim.energy >= DEVICES[device.type].energy;
      const opportunity = sim.opportunity(id);
      const held = run.phase === 'aim' && run.aim !== id;
      if (button instanceof HTMLButtonElement) {
        const hidden = trapPage(slot) !== page;
        if (button.hidden !== hidden) button.hidden = hidden;
        button.disabled = !available || held || !(run.phase === 'aim' || run.phase === 'running');
        button.classList.toggle('cue', opportunity.now && !button.disabled);
        text(button.firstElementChild as HTMLElement, labels[slot++ % TRAPS_PER_PAGE] ?? '');
      }
      const result = results?.[id];
      const status = state === 'broken' ? S().night.broken
        : run.phase === 'ready' && run.blockedHorns.has(id) ? L('Accès bloqué', 'Path blocked')
        : run.phase === 'ready' && !run.onRoute.has(id) ? L('Hors trajet', 'Off route')
        : result?.fired ? trapEffect(device.type, result.contacts ?? result.hits, result.kills)
        : result ? L('Inutilisé', 'Unused')
        : state === 'active' ? visibleEffect(device, sim.time) || S().night.active : state === 'rearming' ? Math.ceil(device.timer) + ' s'
        : !available ? S().night.denied.no_energy : opportunity.now ? trapCue(opportunity) : S().night.ready;
      text(button.lastElementChild as HTMLElement, status);
    }
    this.camera.paint();
  }

  update(dt: number) {
    const run = this.run;
    if (run.phase !== 'running') return;
    this.accumulator += dt;
    if (this.accumulator < DRILL_STEP) return;
    while (this.accumulator >= DRILL_STEP && run.phase === 'running') {
      this.accumulator -= DRILL_STEP;
      const events = run.step();
      this.camera.step(events);
    }
    this.sync();
    if (run.aim !== null) {
      audio.play('ready');
      const button = this.buttons.get(run.sim.device(run.aim)!);
      button?.focus({ preventScroll: true });
      button?.scrollIntoView({ block:'nearest', inline:'nearest' });
    } else if (run.finished) audio.play(run.door ? 'thud' : 'ready');
  }
}
