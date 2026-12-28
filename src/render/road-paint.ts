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
