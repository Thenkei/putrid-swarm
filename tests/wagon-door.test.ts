import { expect, it, vi } from 'vitest';
import { carDepartureShot, departingCar, drawDepartingCar } from '../src/render/car-departure';
import { board, boardTurn } from '../src/render/hero-acts.json';
import ink from '../src/render/wagon-board-ink.json';
import { boardingWear, parkedWear } from '../src/render/wagon-wear';

vi.mock('../src/render/shadows', () => ({ contactShadow() {} }));
vi.mock('../src/render/wagon-wear', () => ({ boardingWear:vi.fn(), parkedWear:vi.fn() }));
vi.mock('../src/engine/assets', async () => {
  const {default:entries}=await import('../public/assets/manifest.json');
  return {sprite:(key:keyof typeof entries) => ({...entries[key],img:key})};
});

it.each([false,true])('keeps the painted turn, door and wear on the same cel (one arm = %s)', one => {
  const shot=carDepartureShot(one)!;
  const drawImage=vi.fn();
  const ctx={save(){},restore(){},transform(){},drawImage} as unknown as CanvasRenderingContext2D;
  const condition={scratches:1,mud:0,wet:0,load:0};
  const seen=new Set<number>();
  const extras=new Set<number>();
  for (const way of ['up','left'] as const) {
    for(let i=0;i<shot.ignitionAt*60;i++) {
      const car=departingCar(shot,i/60,0,way);
      if(car.kind!=='boarding')throw Error('Missing boarding frame');
      drawImage.mockClear();
      drawDepartingCar(ctx,car,{x:400,y:400},363,condition);
      if (car.inbetween !== undefined) {
        expect(drawImage).toHaveBeenCalledTimes(2);
        expect(drawImage.mock.calls[0]).toEqual(['wagon_front',0,0,320,242]);
        expect(parkedWear).toHaveBeenLastCalledWith(ctx,condition,false);
        const [art,x,y,w,h,dx,dy,dw,dh]=drawImage.mock.lastCall!;
        const index=car.inbetween;
        const row=(one?ink.rowsPerVariant:0)+Math.floor(index/ink.columns);
        expect(ink.after[index]).toBe(car.cel);
        expect(art).toBe('wagon_board_ink');
        expect([x,y,w,h]).toEqual([index%ink.columns*ink.w,row*ink.h,ink.w,ink.h]);
        expect([dx,dy,dw,dh]).toEqual([(ink.x-15)/1.5,(ink.y-18)/1.5,w/1.5,h/1.5]);
        extras.add(index);
        continue;
      }
      expect(drawImage).toHaveBeenCalledTimes(1);
      const [art,x,y,w,h,,,dw,dh]=drawImage.mock.lastCall!;
      const pivot=way==='left' && i/60<shot.board.keys[1]!;
      expect(art).toBe(pivot?'wagon_board_turn':'wagon_board');
      const row=(one ? pivot?1:board.rowsPerVariant : 0)+Math.floor(car.cel/board.columns);
      expect([x,y,w,h]).toEqual([car.cel%board.columns*board.cellWidth,row*board.cellHeight,600,444]);
      expect(dw/w).toBeCloseTo(dh/h,10);
      const slot=pivot ? 2*board.cels+Number(one)*boardTurn.cels : Number(one)*board.cels;
      expect(boardingWear).toHaveBeenLastCalledWith(ctx,condition,slot+car.cel);
      seen.add(slot+car.cel);
    }
  }
  expect(seen.size).toBe(board.cels+boardTurn.cels);
  expect(extras.size).toBe(ink.after.length);
});

it.each([false,true])('keeps the original drawings on every key (one arm = %s)', one => {
  const shot=carDepartureShot(one)!;
  const keys=shot.board.keys;
  for (const [cel,phase] of board.keys.entries()) {
    const lo=keys[Math.floor(phase)]!, hi=keys[Math.ceil(phase)]!;
    const time=(lo+hi)/2;
    const car=departingCar(shot,time,0);
    expect(car).toMatchObject({kind:'boarding',cel});
    expect(car).not.toHaveProperty('inbetween');
  }
});
