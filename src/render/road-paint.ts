import type { Approach } from '../core/journey';
import { sprite } from '../engine/assets';

export function callerPainting(c: CanvasRenderingContext2D, mail: boolean) {
  const coat = mail ? '#4e4b47' : '#a04d22';
  const face = sprite(mail ? 'por_mail_alive' : 'por_rival_camper');
  function fill(color: string, path: string) {
    c.fillStyle = color;
    const shape = new Path2D(path);
    c.fill(shape);
    c.strokeStyle = '#251810';
    c.lineWidth = 3;
    c.stroke(shape);
  }
  fill(
    '#312921',
    'M78 342 L103 344 L97 396 L47 396 Q42 380 73 374 Z M115 341 L139 345 L147 375 Q177 389 158 396 L123 396 Z',
  );
  fill(
    '#3a3937',
    'M75 186 L142 186 L148 255 L145 305 L149 369 L119 373 L107 251 L99 310 L104 320 L94 373 L65 369 L69 294 Z',
  );
  fill(coat, 'M76 95 L143 100 L156 182 L148 222 Q104 230 64 218 Z');
  fill('#392b20', 'M70 208 L150 205 L151 217 L69 218 Z');
  if (face) {
    // Both portraits are busts. Keep the raised shoulder free of the map.
    c.save();
    if (!mail) {
      c.beginPath();
      c.rect(43, 0, 157, 120);
      c.clip();
    }
    c.drawImage(face.img, 41, 3, 150, 178);
    c.restore();
    if (!mail) fill('#ccb585', 'M104 162 L169 144 L172 205 L111 212 Z');
  }
  if (mail) fill('#754628', 'M42 157 L84 167 L78 236 L28 225 Z');

}

// Put the approaching figure on the ground behind the glass. The radio can
// extend a trip, so measure perspective from braking distance, not wall time.
export function roadsideFigure(c:CanvasRenderingContext2D, kind:Approach, distance:number, time:number) {
  const scale = 5/(5 + distance);
  const x = 563 + 292*scale;
  const foot = 311 + 151*scale;
  c.save();
  c.translate(x,foot);
  c.scale(scale,scale);
  if (kind === 'herd') {
    const deer = sprite('en_deer_front_a') ?? sprite('en_deer_front');
    if (deer) for(let i=0;i<3;i++) {
      const h = 132 - i*18;
      c.drawImage(deer.img,-190+i*108,-h-i*14,h*deer.w/deer.h,h);
    }
  } else if (kind === 'ambush') {
    const gate = sprite('por_group_committee');
    if (gate) c.drawImage(gate.img,-394,-165,255,170);
    c.fillStyle='#452e1e'; c.fillRect(-470,-62,560,26);
    for(let i=0;i<8;i++){ c.fillStyle='#e2b76e'; c.fillRect(-460+i*70,-58,30,18); }
  } else {
    c.scale(.64,.64);
    c.translate(-110,-400);
    const mail = kind === 'mail';
    c.save();
    c.translate(77,114);
    c.rotate(-.8+.28*Math.sin(time*5));
    c.lineCap='round';
    c.lineWidth=28; c.strokeStyle=mail?'#554f49':'#aa5225';
    c.beginPath(); c.moveTo(0,0); c.lineTo(-8,-86); c.stroke();
    c.fillStyle='#be8554'; c.beginPath(); c.ellipse(-10,-103,12,21,0,0,Math.PI*2); c.fill();
    c.restore();
    callerPainting(c,mail);
  }
  c.restore();
}

// The painted dash includes the wheel rim. Its leather binding and Hugo's
// grips share a pivot, leaving the instruments and windshield fixed.
export function wheelGrip(c: CanvasRenderingContext2D, steering: number, oneArm: boolean, tap: number) {
  const grip = sprite('radio_hands_dial');
  c.save();
  c.translate(333, 866);
  c.rotate(-steering * 1.65);
  c.fillStyle = '#381f10';
  c.fillRect(-10, -276, 20, 36);
  c.fillStyle = '#be8751';
  c.fillRect(-8, -276, 16, 32);
  c.fillStyle = '#f2cb8e';
  c.fillRect(-8, -273, 16, 4);
  if (grip) for (const side of [-1, 1]) {
    if (oneArm && side < 0) continue;
    c.save();
    c.rotate(side * (oneArm ? .43 : .65));
    c.translate(0, -258 + (side > 0 ? 11 * tap : 0));
    c.scale(side, 1);
    c.rotate(-.8 + side * steering * 1.1);
    const h = 87 * grip.h / grip.w;
    c.drawImage(grip.img, -36, -37, 87, h);
    c.restore();
  }
  c.restore();
}
