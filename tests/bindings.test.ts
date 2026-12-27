import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindings, capture, conflict, dayInput, dayKey, decodeBindings, digitShortcut, saveBindings, nightSlot, trapKeys, cameraKeys } from '../src/engine/bindings';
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
    expect(nightSlot(trapKeys,{code:'KeyA',key:'q'})).toBe(1);
    expect(nightSlot(trapKeys,{code:'KeyW',key:'z'})).toBe(-1);
    expect(trapKeyLabels()[1]).toBe('Q');
    expect(physicalRow().join('')).toBe(original);
  });

  it('reserves pause, aiming, scanning, help and navigation, including during drills', () => {
    for (const [code,key] of [['KeyP','p'],['KeyC','c'],['KeyG','g'],['F1','F1'],['Space',' '],['Tab','Tab']]) {
      expect(capture('trap1',code!,key!)).toBeNull();
    }
    expect(nightSlot(cameraKeys,{code:'Numpad4',key:'4'})).toBe(3);
    expect(conflict({},'alert',capture('alert','Numpad3','3')!)).toBe('cam3');
    expect(conflict({},'alert',capture('alert','KeyM','m')!)).toBeUndefined();
  });

  it('treats keypad navigation as navigation even when the physical key is bound', () => {
    saveBindings({trap1:capture('trap1','Digit8','8')!});
    for (const [i,key] of ['Insert','End','ArrowDown','PageDown','ArrowLeft','Clear','ArrowRight','Home','ArrowUp','PageUp'].entries()) {
      const code = 'Numpad' + i;
      expect(digitShortcut({code,key})).toBeNull();
      expect(digitShortcut({code,key:String(i)})).toBe(String(i));
      expect(capture('build3',code,key)).toBeNull();
      expect(capture('trap1',code,key)).toBeNull();
      expect(nightSlot(cameraKeys,{code,key})).toBe(-1);
      expect(nightSlot(trapKeys,{code,key})).toBe(-1);
    }
    expect(nightSlot(trapKeys,{code:'Numpad8',key:'8'})).toBe(0);
    expect(nightSlot(trapKeys,{code:'Digit8',key:'_'})).toBe(0);
  });

  it('rejects broken or overlapping stored bindings and keeps a working session when storage is denied', () => {
    for (const json of ['{','null','{"map":{"key":"0","legend":"0"}}','{"cam1":{"key":"KeyQ","legend":"Q"}}'])
      expect(decodeBindings(json)).toEqual({});
    vi.stubGlobal('localStorage',{setItem:()=>{throw new Error('denied');}});
    const custom = { map:capture('map','KeyL','l')!, cam1:capture('cam1','KeyL','l')! };
    expect(saveBindings(custom)).toBe(false);
    expect(dayKey('map')).toBe('L');
    expect(nightSlot(cameraKeys,{code:'KeyL',key:'l'})).toBe(0);
    expect(decodeBindings(JSON.stringify(bindings()))).toEqual(custom);
  });
});
