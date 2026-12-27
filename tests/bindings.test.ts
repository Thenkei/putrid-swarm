import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindings, capture, conflict, dayInput, dayKey, decodeBindings, saveBindings, nightSlot, trapKeys, cameraKeys } from '../src/engine/bindings';
import { physicalRow, trapKeyLabels } from '../src/engine/keys';

afterEach(() => {
  saveBindings({});
  vi.unstubAllGlobals();
});

describe('PC controls', () => {
  it('uses the printed letter for the map and physical digits for the build row', () => {
    expect(dayInput({ code:'Semicolon', key:'m' })).toBe(dayKey('map'));
    expect(dayInput({ code:'Digit6', key:'-' })).toBe('6');
    expect(dayInput({ code:'Numpad2', key:'ArrowDown' })).not.toBe('2');
    expect(capture('build3','Digit2','é')).toEqual({key:'2',legend:'2'});
    expect(capture('notebook','Digit1','&')).toBeNull();
    expect(capture('build3','Digit0','à')).toBeNull();
  });

  it('keeps AZERTY scan codes, the original music row and custom legends independent', () => {
    const original = physicalRow().join('');
    const remap = capture('trap2','KeyA','q')!;
    expect(remap).toEqual({key:'KeyA',legend:'Q'});
    expect(conflict({},'trap2',capture('trap2','KeyQ','a')!)).toBe('trap1');
    saveBindings({trap2:remap});
    expect(nightSlot(trapKeys,'KeyA')).toBe(1);
    expect(nightSlot(trapKeys,'KeyW')).toBe(-1);
    expect(trapKeyLabels()[1]).toBe('Q');
    expect(physicalRow().join('')).toBe(original);
  });

  it('reserves pause, aiming, scanning, help and navigation, including during drills', () => {
    for (const [code,key] of [['KeyP','p'],['KeyC','c'],['KeyG','g'],['F1','F1'],['Space',' '],['Tab','Tab']]) {
      expect(capture('trap1',code!,key!)).toBeNull();
    }
    expect(nightSlot(cameraKeys,'Numpad4')).toBe(3);
    expect(conflict({},'alert',capture('alert','Numpad3','3')!)).toBe('cam3');
    expect(conflict({},'alert',capture('alert','KeyM','m')!)).toBeUndefined();
  });

  it('rejects broken or overlapping stored bindings and keeps a working session when storage is denied', () => {
    for (const json of ['{','null','{"map":{"key":"0","legend":"0"}}','{"cam1":{"key":"KeyQ","legend":"Q"}}'])
      expect(decodeBindings(json)).toEqual({});
    vi.stubGlobal('localStorage',{setItem:()=>{throw new Error('denied');}});
    const custom = { map:capture('map','KeyL','l')!, cam1:capture('cam1','KeyL','l')! };
    expect(saveBindings(custom)).toBe(false);
    expect(dayKey('map')).toBe('L');
    expect(nightSlot(cameraKeys,'KeyL')).toBe(0);
    expect(decodeBindings(JSON.stringify(bindings()))).toEqual(custom);
  });
});
