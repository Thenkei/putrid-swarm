import { contactShadow, paintProp } from './prop-paint';

// The red counter ends at (511, 419). The foot sits on the floor in front of its skirting.
const x = 494, y = 400;
export const spareOutline = ([
  [-12, -43], [12, -43], [13, -31], [25, -22], [25, 27], [20, 39],
  [0, 43], [-20, 39], [-25, 27], [-25, -22], [-13, -31],
] as const).map(([u, v]) => [x + u, y + v] as const);

function bottle(label: string) {
  return paintProp(160, 112, c => {
    const ink = '#39231b';
    c.lineJoin = c.lineCap = 'round';
    function shape(d: string, fill: string | CanvasGradient, width = 1.4) {
      const path = new Path2D(d);
      c.fillStyle = fill;
      c.fill(path);
      c.lineWidth = width;
      c.strokeStyle = ink;
      c.stroke(path);
    }
    function line(d: string, color: string, width = 1) {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.stroke(new Path2D(d));
    }

    // Window on the right. The counter catches the upper part of the cast shadow.
    contactShadow(c, -21, 0, 15, 41, .05, .42);
    contactShadow(c, -21, 40, 48, 12, -.15, .55);
    contactShadow(c, 0, 37, 28, 10, 0, .95);
    const enamel = c.createLinearGradient(-25, 0, 25, -1);
    ['#665345', '#353638', '#3d4948', '#52615a', '#827e65', '#a8a17b', '#64584a']
      .forEach((color, i) => enamel.addColorStop(i / 6, color));
    shape('M-20 27 L-20 37 C-18 44 17 44 20 37 L20 27Z', '#453328');
    line('M-18 37 Q-8 42 17 38', '#ab7949');
    shape('M-24 -15 C-24 -37 22 -39 24 -16 L24 24 C24 42 -24 42 -24 25Z', enamel);
    const top = c.createLinearGradient(0, -32, 1, -12);
    top.addColorStop(0, '#ffdc94ba');
    top.addColorStop(1, '#ebbb7100');
    c.fillStyle = top;
    c.fill(new Path2D('M-23 -14 C-23 -35 22 -38 23 -15 Q7 -4 -23 -14'));
    line('M-23 -17 Q-20 -7 8 -10 M-23 23 C-21 32 19 34 24 22 M-22 26 Q-18 32 -5 32', '#271915ae', 1.5);
    line('M3 29 Q20 28 23 22 M11 -11 L19 -13 M13 -26 Q19 -25 22 -19', '#ffdb91', 1.25);
    line('M-20 -10 L-20 12 M-19 18 L-19 21 M17 11 L17 21 M19 15 L19 18', '#e7bf7659');
    // Worn enamel, lifting at the rolled seams.
    line('M-19 22 l4 2 2 -1 M-22 -13 l3 2 M15 25 l2 -2 M6 31 l5 -1 M19 -9 l2 -2', '#854020', 2);
    line('M-19 23 l2 1 M-13 25 l3 1 M15 24 l1 -1 M7 32 l3 -1 M20 -8 l1 -1', '#edb76c');
    shape('M-13 -32 L-13 -39 C-12 -45 11 -45 13 -40 L13 -32 C11 -25 -11 -25 -13 -32Z', enamel);
    shape('M-13 -40 C-11 -45 12 -44 13 -40 C11 -35 -11 -35 -13 -40Z', '#413129', 1);
    line('M-10 -38 Q0 -34 12 -39 M10 -36 L10 -32', '#e6bf80');
    shape('M-4 -39 L-4 -44 L4 -44 L4 -39Z', '#ae6931', 1);
    line('M-3 -44 L3 -44', '#ffd891', 1.5);
    // String and a crooked reservation tag, with a narrow shadow on the enamel.
    line('M-9 -29 Q-6 -23 3 -8 L11 -30', '#36251d', 2.2);
    line('M-9 -30 Q-6 -24 3 -9 L11 -31', '#dfb773');
    c.rotate(-.16);
    c.shadowColor = '#201109bd';
    c.shadowOffsetY = 3;
    c.shadowBlur = 3;
    shape('M-10 -6 L2 -11 L14 -7 L14 11 L-10 10Z', '#dabb83', .85);
    c.shadowColor = 'transparent';
    c.fillStyle = '#682f1d';
    c.fillRect(1, -8, 2, 2);
    c.font = 'bold 9px Georgia';
    c.textAlign = 'center';
    c.fillText(label, 2, 5, 21);
  });
}

let cached: { label: string; draw: ReturnType<typeof bottle> } | undefined;
export function drawBottle(ctx: CanvasRenderingContext2D, label: string) {
  if (cached?.label !== label) cached = { label, draw: bottle(label) };
  cached.draw(ctx, x, y);
}
