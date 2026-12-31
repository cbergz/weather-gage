type Kid = Node | string | null | undefined | false;
type Attrs = Record<string, unknown>;
/** h('button.primary', { onclick }, 'text') */
export function h<T extends HTMLElement = HTMLElement>(spec: string, attrs?: Attrs | Kid | null, ...kids: Kid[]): T {
  const [tag, ...cls] = spec.split('.'), e = document.createElement(tag || 'div') as T; if (cls.length) e.className = cls.join(' ');
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node)) kids.unshift(attrs as Kid);
  else if (attrs) for (const [k, v] of Object.entries(attrs as Attrs)) { if (k.startsWith('on')) (e as unknown as Attrs)[k] = v; else if (k === 'style') e.style.cssText = String(v); else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, String(v)); }
  e.append(...kids.filter((k): k is Node | string => !!k || k === '')); return e;
}
export const text = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
export const show = (e: HTMLElement, on: boolean) => { if (e.hidden === on) e.hidden = !on; };
export const key = (k: string) => h('kbd', k);
export function hidpi(w: number, hh: number): [HTMLCanvasElement, CanvasRenderingContext2D] { const c = document.createElement('canvas'), d = Math.min(2, devicePixelRatio || 1); c.width = w * d; c.height = hh * d; c.style.width = w + 'px'; c.style.height = hh + 'px'; const g = c.getContext('2d')!; g.scale(d, d); return [c, g]; }
