import { DEVICES, HOUSE_MAX_HP } from '../core/data/devices';
import type { Prop } from '../core/map';
import { catchesEnemy, type SimEvent } from '../core/night';
import { DRILL_STEP, type YardDrill } from '../core/yard-drill';
import type { GameState } from '../core/types';
import { audio } from '../engine/audio';
import { DefenseMotion } from '../render/defenses';
import { Footing } from '../render/footing';
import { doorStance, THRESHOLDS } from '../render/house';
import { LogReactions } from '../render/log-sweep';
import { cameraView, project, unproject, type View } from '../render/projection';
import { applyCctv, applyNight, drawWorld, houseLights, pickDevice,
  type DeviceVisual, type Fallen, type Light, type Particle } from '../render/world';
import { yardSetting } from '../render/yard-picture';
import type { TrapPages } from './trap-pages';
import { addTrapLights, trapVisuals, TRIGGER_SOUND } from './trap-camera';

// Three fixed backing sizes keep the lighting cache bounded during a window resize.
const glass = (ratio: number) => ratio < 1.1 ? [736, 960] as const
  : ratio > 2.05 ? [1080, 448] as const : [960, 576] as const;

/** A stationary camera which includes the whole route, even after a fence detour. */
export class DrillCamera {
  private view!: View;
  private readonly motion = new DefenseMotion();
  private readonly reactions = new LogReactions();
  private readonly footing = new Footing();
  private readonly particles: Particle[] = [];
  private readonly fallen: Fallen[] = [];
  private readonly revealed = new Set<Prop>();
  private devices: DeviceVisual[] = [];
  private readonly scene;
  hover: number | null = null;

  constructor(private readonly canvas: HTMLCanvasElement, state: GameState, private readonly run: YardDrill, private readonly pages: TrapPages) {
    this.scene = yardSetting(state);
    this.motion.update(run.sim);
  }

  resize() {
    const { width, height } = this.canvas.getBoundingClientRect();
    if (!width || !height) return;
    const [w,h] = glass(width / height);
    this.canvas.width = w;
    this.canvas.height = h;
    const view = cameraView(this.run.path.doors[0] ?? this.run.sector, { x:0, y:0, w, h }, 1);
    const steps = this.run.path.routes.flat().map(c => project(view, c.x + .5, c.y + .5));
    const xs = steps.map(p => p.x), ys = steps.map(p => p.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const middle = unproject(view, (x0 + x1) / 2, (y0 + y1) / 2 - 28);
    // object-fit: cover. Fit the walkers, their feet and the log key in the visible crop.
    const scale = Math.max(width/w, height/h);
    const zoom = Math.min(2.4, width / scale / (x1-x0+120), height / scale / (y1-y0+142));
    this.view = { ...view, cx: middle.gx, cy: middle.gy, zoom };
    this.paint();
  }

  pick(event: MouseEvent) {
    const rect = this.canvas.getBoundingClientRect();
    const scale = Math.max(rect.width / this.view.w, rect.height / this.view.h);
    const x = this.view.w / 2 + (event.clientX - rect.left - rect.width / 2) / scale;
    const y = this.view.h / 2 + (event.clientY - rect.top - rect.height / 2) / scale;
    const { sim, aim } = this.run;
    const hit = pickDevice(this.view, this.devices, x, y, true, sim.houseHp / HOUSE_MAX_HP,
      { time: sim.time, defenseMotion: this.motion, revealedProps: this.revealed });
    return hit && sim.takesOrder(hit.id) && (aim === null || aim === hit.id) ? hit.id : null;
  }

  step(events: SimEvent[]) {
    const { sim } = this.run;
    this.motion.update(sim);
    this.reactions.advance(sim.time);
    for (const body of this.fallen) body.age += DRILL_STEP;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const particle = this.particles[i]!;
      particle.age += DRILL_STEP;
      if (particle.age >= particle.life) this.particles.splice(i, 1);
    }
    for (const e of events) {
      switch (e.type) {
        case 'log_release': this.reactions.release(e.contactAt, e.sweeps, sim.time); break;
        case 'log_contact': {
          const foot = e.target && doorStance(e.target);
          this.particles.push({ kind:'dust', x: foot?.x ?? e.x, y: foot?.y ?? e.y, age:0, life:.42, radius:1.1 });
          audio.play('log');
          break;
        }
        case 'enemy_dead': {
          const p = doorStance(e.pose);
          this.fallen.push({ id:e.id, type:e.enemy, x:p.x, y:p.y, fx:p.fx, fy:p.fy, crawlDepth:p.crawlDepth, age:0,
            ...(p.threshold && { threshold:p.threshold }), ...(p.nettedFor !== undefined && { nettedFor:p.nettedFor }) });
          audio.play('kill', .55);
          break;
        }
        case 'trigger': {
          const sound = TRIGGER_SOUND[e.device];
          if (sound && e.device !== 'log') audio.play(sound, e.auto ? .6 : 1);
          if (e.device === 'spikes' || e.device === 'barrier') this.particles.push({
            kind:'burst', rig:e.device, x:e.x+.5, y:e.y+.5, age:0, life:e.device === 'spikes' ? .43 : .36,
            facing: sim.device(e.deviceId)!.facing,
          });
          break;
        }
      }
    }
  }

  paint() {
    const { sim, sector, aim, finished } = this.run;
    const ctx = this.canvas.getContext('2d')!;
    const view = this.view, time = sim.time, houseHpRatio = sim.houseHp / HOUSE_MAX_HP;
    const focus = aim ?? this.hover;
    const target = focus !== null ? sim.device(focus) : null;
    this.devices = trapVisuals(sim, this.pages.visible(this.run.controls, this.run.manual), !finished, focus);
    if (!view) return;
    ctx.clearRect(0, 0, view.w, view.h);
    drawWorld(ctx, view, {
      ...this.scene, night: true, time, houseHpRatio, devices: this.devices,
      barricades: sim.barricades, defenseMotion: this.motion, particles: this.particles,
      enemies: this.footing.enemies(this.reactions.enemies(sim.enemies, time), time),
      fallen: this.footing.bodies(this.reactions.bodies(this.fallen, time), time),
      routes: this.run.path.routes, markedTrail: true,
      drivewayTargets: this.run.path.routes[0] ?? [],
      ...(target && { hoverCell: target, hoverRadius: DEVICES[target.type].radius }),
    }, this.revealed);
    const sill = THRESHOLDS[this.run.path.doors[0] ?? sector];
    const lights: Light[] = [
      ...houseLights(view.rot, sim.barricades, houseHpRatio),
      { gx:sill.gx, gy:sill.gy, radius:3, color:'rgba(255,196,120,.72)', lift:10 },
    ];
    addTrapLights(sim, lights);
    applyNight(ctx, view, lights, time, .24);
    applyCctv(ctx, view, time, .55);
    if (aim !== null && target) {
      // Mark the actual targets while the drill is stopped, including the villager at the door.
      for (const enemy of sim.enemies) {
        if (!catchesEnemy(target, enemy)) continue;
        const foot = doorStance(enemy);
        const point = project(view, foot.x, foot.y);
        ctx.save();
        ctx.translate(point.x, point.y);
        ctx.scale(view.zoom, view.zoom);
        ctx.beginPath();
        ctx.ellipse(0, 0, 14, 6, 0, 0, Math.PI * 2);
        ctx.lineWidth = 3.8;
        ctx.strokeStyle = '#211805';
        ctx.stroke();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffdb72';
        ctx.stroke();
        ctx.restore();
      }
    }
  }
}
