// Day shortcuts follow the printed letters (notably M on AZERTY). The night
// console has a physical row, so keep the position and the legend separately.
export const buildKeys = ['build1','build2','build3','build4','build5','build6','build7'] as const;
export const cameraKeys = ['cam1','cam2','cam3','cam4'] as const;
export const trapKeys = ['trap1','trap2','trap3','trap4','trap5','trap6'] as const;
export const dayActions = ['notebook', 'map', 'flip', 'rotate', 'boot', 'supplies', ...buildKeys] as const;
export const nightActions = ['alert', ...cameraKeys, ...trapKeys] as const;
export type DayAction = typeof dayActions[number];
export type NightAction = typeof nightActions[number];
export type Action = DayAction | NightAction;
export const defaults: Record<Action, string> = {
  notebook:'N', map:'M', flip:'R', rotate:'F', boot:'C', supplies:'T',
  build1:'1', build2:'2', build3:'3', build4:'4', build5:'5', build6:'6', build7:'7',
  alert:'Space', cam1:'Digit1', cam2:'Digit2', cam3:'Digit3', cam4:'Digit4',
  trap1:'KeyQ', trap2:'KeyW', trap3:'KeyE', trap4:'KeyR', trap5:'KeyT', trap6:'KeyY',
};
const storageKey = 'putrid-swarm.bindings.v1';
export type Binding = { key: string; legend: string };
export type Bindings = Partial<Record<Action, Binding>>;
const allActions: readonly Action[] = [...dayActions, ...nightActions];
const night = (action: Action): action is NightAction => (nightActions as readonly Action[]).includes(action);
const letter = (s: string) => /^\p{L}$/u.test(s);
type KeyStroke = Pick<KeyboardEvent, 'key' | 'code'>;

/** The top row works by position on AZERTY too. A keypad navigation event
 * (e.g. Numpad2 producing ArrowDown) must stay available for navigation. */
export function digitShortcut({ code, key }: KeyStroke): string | null {
  if (/^Digit\d$/.test(code)) return code.slice(-1);
  return /^Numpad\d$/.test(code) && /^\d$/.test(key) ? key : null;
}

/** Navigation, camera cycling, fixed tools and browser chords keep their keys. */
export function capture(action: Action, code: string, key: string): Binding | null {
  const digit = digitShortcut({ code, key });
  const legend = digit ?? key.toUpperCase();
  if (night(action)) {
    if (action === 'alert' && code === 'Space') return { key: 'Space', legend: 'Space' };
    if (digit) return { key: 'Digit' + digit, legend };
    if (!/^(Key[A-Z]|Semicolon|Comma|Period|Quote|BracketLeft|BracketRight|Slash)$/.test(code)
      || ['KeyP','KeyG','KeyC'].includes(code) || !letter(legend)) return null;
    return { key: code, legend };
  }
  if (digit ? (!action.startsWith('build') || digit === '0') : !letter(legend)) return null;
  if (legend === 'I' || (legend === 'T' && action !== 'supplies')) return null;
  return { key: legend, legend };
}

export function conflict(keys: Bindings, action: Action, binding: Binding): Action | undefined {
  return (night(action) ? nightActions : dayActions).find(other =>
    action !== other && (keys[other]?.key ?? defaults[other]) === binding.key);
}

export function decodeBindings(data: string): Bindings {
  try {
    const saved = JSON.parse(data);
    const valid: Bindings = {};
    for (const action of allActions) {
      const row = saved[action];
      if (typeof row?.key !== 'string' || typeof row.legend !== 'string') continue;
      const code = night(action) ? row.key : /^\d$/.test(row.key) ? 'Digit' + row.key : 'Key' + row.key;
      const binding = capture(action, code, row.legend);
      if (binding && binding.key === row.key && binding.legend === row.legend) valid[action] = binding;
    }
    // Conflicting records must never make two actions fire from one press.
    for (const action of allActions) {
      if (valid[action] && conflict(valid, action, valid[action])) return {};
    }
    return valid;
  } catch { return {}; }
}

function load(): Bindings {
  try { return decodeBindings(localStorage.getItem(storageKey) ?? '{}'); } catch { return {}; }
}
let current = load();
export const bindings = (): Readonly<Bindings> => current;
export const dayKey = (action: DayAction): string => current[action]?.key ?? defaults[action];
export const nightCode = (action: NightAction): string => current[action]?.key ?? defaults[action];
export const nightLabel = (action: NightAction): string => current[action]?.legend ?? defaults[action].replace(/^(Digit|Key)/, '');

export function saveBindings(next: Bindings): boolean {
  current = { ...next };
  try { localStorage.setItem(storageKey, JSON.stringify(current)); return true; } catch { return false; }
}

export function dayInput(event: KeyStroke): string {
  return digitShortcut(event) ?? event.key.toUpperCase();
}

export function nightSlot(keys: readonly NightAction[], event: KeyStroke): number {
  const digit = digitShortcut(event);
  const physical = digit ? 'Digit' + digit : event.code;
  return keys.findIndex(action => nightCode(action) === physical);
}

export const cameraLabel = (index: number) => nightLabel(cameraKeys[index]!);
export const cameraRow = () => cameraKeys.map(nightLabel).join(' ');
export const buildLabel = (index: number) => dayKey(buildKeys[index]!);
export const buildRow = () => buildKeys.every(k => dayKey(k) === defaults[k]) ? '1 – 7' : buildKeys.map(dayKey).join(' ');
