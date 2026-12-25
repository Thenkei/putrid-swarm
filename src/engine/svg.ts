// The few SVG nodes the drawn boards need: numbers are cut to what a screen can show.

export type SvgAttrs = Readonly<Record<string, string | number>>;

export function setSvg(node: SVGElement, attrs: SvgAttrs): void {
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, typeof value === 'number' ? value.toFixed(2) : value);
}

export function svg(tag: string, attrs: SvgAttrs = {}, children: readonly SVGElement[] = []): SVGElement {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  setSvg(node, attrs);
  node.append(...children);
  return node;
}
