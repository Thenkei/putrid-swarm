import { DEVICES, isAuto } from '../core/data/devices';
import { sectorOf } from '../core/map';
import type { DeviceRuntime } from '../core/night';
import { SECTOR_IDS, type GameState, type SectorId } from '../core/types';
import { DRILL_SIZE, DRILL_STEP, YardDrill } from '../core/yard-drill';
import type { Trail } from '../core/yard-forecast';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { fmt, line as L, S } from '../engine/i18n';
import { TRAP_KEY_CODES, trapKeyLabels } from '../engine/keys';
import { trapCue } from './trap-camera';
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
  private lastHit = '';
  private readonly resize = new ResizeObserver(() => this.camera.resize());
  private readonly root = el('dialog', { class: 'yard-drill' });
  private readonly canvas = el('canvas');
  private readonly count = el('b');
  private readonly energy = el('span');
  private readonly caption = el('p', { class:'drill-tip' });
  private readonly pages = new TrapPages(page => {
    if (this.run.phase === 'aim') return;
    this.pages.select(this.run.sector, page);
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

  constructor(private readonly state: GameState, sector: SectorId, private readonly leave: (path?: Trail) => void) {
    const title = L('Essai à blanc', 'Practice run');
    const close = el('button', { class: 'drill-close', text: L('Retour', 'Back'), onClick: () => this.close() });
    const trace = el('button', { class: 'drill-trace', text: L('Voir le trajet', 'Show route'),
      onClick: () => this.close(this.run.trail) });
    const tabs = SECTOR_IDS.map(side => el('button', {
      text: S().sector[side], data:{ side }, onClick: () => {
        if (side === this.run.sector) return;
        audio.play('camera');
        this.reset(side);
      },
    }));
    this.root.setAttribute('aria-label', title);
    this.caption.setAttribute('role','status');
    this.root.append(
      el('header', {}, [el('h2', { text:title }), el('span', { text:L('Temps et stock intacts', 'No time or supplies spent') }), this.pages.root, close]),
      el('section', { class:'drill-screen' }, [
        el('div', { class:'drill-glass' }, [this.canvas]),
        el('div', { class:'drill-meter' }, [this.count, this.energy]),
        this.caption,
      ]),
      el('section', { class:'drill-keys' }, [
        el('div', { class:'drill-hedges' }, tabs),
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
    const { sector, sim } = this.run;
    const devices = sim.manualDevicesIn(sector);
    if (this.pages.keyDown(event, sector, devices.length)) return;
    const slot = TRAP_KEY_CODES.findIndex(code => code === event.code);
    if (slot < 0) return;
    const trap = this.pages.visible(sector, devices)[slot];
    if (trap) this.fire(trap.id);
    else this.sync();
  }

  dispose() {
    this.resize.disconnect();
    this.root.close();
    this.root.remove();
  }

  private close(path?: Trail) {
    this.dispose();
    this.leave(path);
  }

  private reset(sector: SectorId) {
    const guided = this.run?.guided ?? true;
    const run = this.run = new YardDrill(this.state.yard, sector);
    run.guided = guided;
    this.accumulator = 0;
    this.lastHit = '';
    this.camera = new DrillCamera(this.canvas, this.state, run, this.pages);
    this.root.querySelectorAll<HTMLElement>('[data-side]').forEach(button =>
      button.setAttribute('aria-pressed', String(button.dataset.side === sector)));
    this.buttons.clear();
    this.switches.replaceChildren();
    for (const device of run.sim.manualDevicesIn(sector)) {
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
      if (!isAuto(device.type) || sectorOf(device.x, device.y) !== sector) continue;
      const row = el('div', { class:'drill-auto', data:{ trap:String(device.id) } }, [
        el('em', { text:S().day.tagAuto }), el('span', { text:S().device[device.type].name }), el('small'),
      ]);
      this.switches.append(row);
      this.buttons.set(device, row);
    }
    if (!this.buttons.size) this.switches.append(el('span', { text:L('Aucun piège de ce côté.', 'No traps on this side.') }));
    this.guide.hidden = !this.hasLog();
    if (this.root.open) this.camera.resize();
    this.sync();
  }

  private hasLog() {
    return [...this.buttons.keys()].some(d => d.type === 'log' && d.state !== 'broken');
  }

  private highlight(id: number | null) {
    if (this.camera.hover === id) return;
    this.camera.hover = id;
    this.canvas.style.cursor = id !== null ? 'pointer' : '';
    this.camera.paint();
  }

  private fire(id: number) {
    if (!this.run.fire(id)) return;
    this.play.focus({ preventScroll: true });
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
      case 'ready': return L('Arrêtez les trois villageois avant la porte.', 'Stop all three villagers before the door.');
      case 'paused': return L('Essai en pause.', 'Practice paused.');
      case 'aim': return L('Ils sont à portée. Lâchez le rondin !', 'They’re in range. Release the log!');
      case 'clear': return L('Porte intacte. Essayez une autre haie.', 'Door intact. Try another hedge.');
      case 'timeout': return L('Il reste des villageois dans la cour.', 'Time is up. Villagers are still in the yard.');
      case 'reached': return S().sector[run.door!] + L(' · Porte atteinte. ', ' · Door reached. ') + (run.missed
        ? L('Rondin lâché à vide. Attendez le jaune.', 'The log missed. Wait for yellow.')
        : L('Renforcez ce trajet.', 'Reinforce this route.'));
      case 'running':
        if (run.missed) return L('Le rondin est passé à vide. Il doit se réarmer.', 'The log missed. It has to reset.');
        if (this.lastHit) return this.lastHit;
        if (this.hasLog()) return L('Attendez le signal jaune du rondin.', 'Wait for the yellow log cue.');
        if ([...this.buttons.keys()].some(d => isAuto(d.type) && d.state !== 'broken'))
          return L('Les pieux et filets se déclenchent seuls.', 'Stakes and nets fire automatically.');
        return L('Observez par où ils arrivent.', 'Watch where they come from.');
    }
  }

  private sync() {
    const run = this.run, sim = run.sim;
    const devices = sim.manualDevicesIn(run.sector);
    const aiming = run.aim !== null;
    const showLog = aiming && this.root.dataset.phase !== 'aim';
    if (showLog) this.pages.select(run.sector, trapPage(devices.findIndex(d => d.id === run.aim)));
    this.pages.sync(sim, run.sector, devices, run.phase === 'running', aiming);
    const page = this.pages.current(run.sector, devices.length);
    this.root.dataset.phase = run.phase;
    this.root.dataset.sector = run.sector;
    text(this.count, L('Arrêtés ', 'Stopped ') + run.stopped + ' / ' + DRILL_SIZE);
    text(this.energy, fmt(S().night.energy, { p: Math.round(sim.energy) }));
    text(this.caption, this.hint());
    text(this.play, run.finished ? L('Refaire', 'Retry') : run.phase === 'ready' ? L('Lancer', 'Start')
      : run.phase === 'running' ? 'Pause' : run.phase === 'aim' ? L('Laisser passer', 'Let pass') : L('Reprendre', 'Resume'));
    this.guide.setAttribute('aria-pressed', String(run.guided));
    text(this.guide, L('Pause au rondin', 'Pause at log') + ' · ' + (run.guided ? S().title.on : S().title.off));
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
        : result?.kills ? fmt(L('{n} {n:arrêté|arrêtés}', '{n} stopped'), { n:result.kills })
        : result?.hits ? fmt(L('{n} {n:touché|touchés}', '{n} hit'), { n:result.hits })
        : result ? (result.fired ? L('Activé', 'Fired') : L('Inutilisé', 'Unused'))
        : state === 'active' ? S().night.active : state === 'rearming' ? Math.ceil(device.timer) + ' s'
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
      for (const event of events) {
        if (event.type === 'trigger') {
          const note = event.kills ? fmt(L('{n} {n:arrêté|arrêtés}', '{n} stopped'), { n:event.kills })
            : event.hits ? fmt(L('{n} {n:touché|touchés}', '{n} hit'), { n:event.hits }) : L('déclenché', 'fired');
          this.lastHit = S().device[event.device].name + ' · ' + note;
        }
      }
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
