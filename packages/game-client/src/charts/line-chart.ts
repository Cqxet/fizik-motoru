/**
 * Küçük, bağımlılıksız SVG çizgi grafiği: tek y ekseni, ince çizgiler,
 * geri planda kalan ızgara, en yakın x'e yapışan dikey imleç ve tüm
 * serileri gösteren araç ipucu. ≥2 seride lejant ve çizgi sonu etiketleri.
 * Etiketler textContent ile yazılır.
 */

export interface Series {
  readonly name: string;
  /** Çizgi sonu etiketi (kısa); yoksa name. */
  readonly label?: string;
  /** CSS rengi (rol değişkeni, ör. var(--series-1)). */
  readonly color: string;
  readonly xs: readonly number[];
  readonly ys: readonly number[];
}

export interface LineChartOptions {
  readonly title: string;
  readonly xLabel: string;
  readonly yLabel: string;
  readonly formatX: (x: number) => string;
  readonly formatY: (y: number) => string;
  readonly height?: number;
  /** y ekseni sıfırı içersin mi (büyüklükler için evet). */
  readonly includeZero?: boolean;
}

const SVG = 'http://www.w3.org/2000/svg';

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent?: Element): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.appendChild(e);
  return e;
}

function niceTicks(min: number, max: number, count = 5): number[] {
  const span = max - min || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9 * span; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

export function renderLineChart(host: HTMLElement, series: readonly Series[], o: LineChartOptions): void {
  host.replaceChildren();
  host.classList.add('chart');
  const title = document.createElement('div');
  title.className = 'chart-title';
  title.textContent = o.title;
  host.appendChild(title);

  if (series.length >= 2) {
    const legend = document.createElement('div');
    legend.className = 'legend';
    for (const s of series) {
      const item = document.createElement('span');
      const key = document.createElement('span');
      key.className = 'key-line';
      key.style.background = s.color;
      item.append(key, document.createTextNode(s.name));
      legend.appendChild(item);
    }
    host.appendChild(legend);
  }

  const W = host.clientWidth || 520, H = o.height ?? 220;
  const m = { l: 52, r: series.length >= 2 ? 72 : 16, t: 10, b: 34 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;

  let xmin = Infinity, xmax = -Infinity, ymin = o.includeZero ? 0 : Infinity, ymax = o.includeZero ? 0 : -Infinity;
  for (const s of series) {
    for (const x of s.xs) { xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); }
    for (const y of s.ys) if (Number.isFinite(y)) { ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); }
  }
  const yt = niceTicks(ymin, ymax);
  ymin = Math.min(ymin, yt[0]!); ymax = Math.max(ymax, yt.at(-1)!);
  const sx = (x: number): number => m.l + ((x - xmin) / (xmax - xmin || 1)) * iw;
  const sy = (y: number): number => m.t + ih - ((y - ymin) / (ymax - ymin || 1)) * ih;

  const svg = el('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': o.title });
  host.appendChild(svg);

  for (const v of yt) {
    el('line', { x1: m.l, x2: m.l + iw, y1: sy(v), y2: sy(v), class: 'grid' }, svg);
    el('text', { x: m.l - 6, y: sy(v) + 4, 'text-anchor': 'end', class: 'tick' }, svg).textContent = o.formatY(v);
  }
  for (const v of niceTicks(xmin, xmax, 6)) {
    el('text', { x: sx(v), y: m.t + ih + 16, 'text-anchor': 'middle', class: 'tick' }, svg).textContent = o.formatX(v);
  }
  el('line', { x1: m.l, x2: m.l + iw, y1: m.t + ih, y2: m.t + ih, class: 'axis' }, svg);
  el('text', { x: m.l + iw / 2, y: H - 4, 'text-anchor': 'middle', class: 'axis-label' }, svg).textContent = o.xLabel;
  el('text', { x: 12, y: m.t + ih / 2, transform: `rotate(-90 12 ${m.t + ih / 2})`, 'text-anchor': 'middle', class: 'axis-label' }, svg).textContent = o.yLabel;

  for (const s of series) {
    let d = '';
    s.xs.forEach((x, i) => {
      const y = s.ys[i]!;
      if (Number.isFinite(y)) d += `${d ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`;
    });
    el('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
  }
  // Çizgi sonu etiketleri: dikeyde en az 12 px aralıkla itilerek çakışma önlenir.
  if (series.length >= 2) {
    const labels = series
      .filter((s) => s.xs.length > 0 && Number.isFinite(s.ys.at(-1)!))
      .map((s) => ({ text: s.label ?? s.name, x: sx(s.xs.at(-1)!) + 6, y: sy(s.ys.at(-1)!) + 4 }))
      .sort((p, q) => p.y - q.y);
    for (let i = 1; i < labels.length; i++) labels[i]!.y = Math.max(labels[i]!.y, labels[i - 1]!.y + 12);
    const overflow = labels.length > 0 ? labels.at(-1)!.y - (m.t + ih + 4) : 0;
    for (const l of labels) {
      el('text', { x: l.x, y: l.y - Math.max(0, overflow), class: 'direct-label' }, svg).textContent = l.text;
    }
  }

  // ---- İmleç + araç ipucu ----
  const cross = el('line', { y1: m.t, y2: m.t + ih, class: 'crosshair', visibility: 'hidden' }, svg);
  const dots = series.map((s) => el('circle', { r: 4, fill: s.color, stroke: 'var(--surface-1)', 'stroke-width': 2, visibility: 'hidden' }, svg));
  const tip = document.createElement('div');
  tip.className = 'tooltip';
  tip.hidden = true;
  host.appendChild(tip);
  const hit = el('rect', { x: m.l, y: m.t, width: iw, height: ih, fill: 'transparent', tabindex: 0 }, svg);

  const ref = series[0]!;
  const show = (idx: number): void => {
    const x = ref.xs[idx]!;
    cross.setAttribute('x1', String(sx(x)));
    cross.setAttribute('x2', String(sx(x)));
    cross.setAttribute('visibility', 'visible');
    tip.replaceChildren();
    const head = document.createElement('div');
    head.className = 'tip-x';
    head.textContent = `${o.xLabel}: ${o.formatX(x)}`;
    tip.appendChild(head);
    series.forEach((s, k) => {
      const j = nearest(s.xs, x);
      const y = s.ys[j]!;
      dots[k]!.setAttribute('cx', String(sx(s.xs[j]!)));
      dots[k]!.setAttribute('cy', String(sy(y)));
      dots[k]!.setAttribute('visibility', Number.isFinite(y) ? 'visible' : 'hidden');
      const row = document.createElement('div');
      row.className = 'tip-row';
      const key = document.createElement('span');
      key.className = 'key-line';
      key.style.background = s.color;
      const val = document.createElement('strong');
      val.textContent = o.formatY(y);
      const name = document.createElement('span');
      name.className = 'tip-name';
      name.textContent = series.length >= 2 ? s.name : o.yLabel;
      row.append(key, val, name);
      tip.appendChild(row);
    });
    tip.hidden = false;
    const px = sx(x);
    tip.style.left = `${px + 12 + 170 > W ? px - 12 - 170 : px + 12}px`;
    tip.style.top = `${m.t + 28}px`;
  };
  const hide = (): void => {
    cross.setAttribute('visibility', 'hidden');
    dots.forEach((d) => d.setAttribute('visibility', 'hidden'));
    tip.hidden = true;
  };
  let focusIdx = 0;
  hit.addEventListener('pointermove', (ev) => {
    const r = svg.getBoundingClientRect();
    const x = xmin + ((ev.clientX - r.left - m.l) / iw) * (xmax - xmin);
    focusIdx = nearest(ref.xs, x);
    show(focusIdx);
  });
  hit.addEventListener('pointerleave', hide);
  hit.addEventListener('focus', () => show(focusIdx));
  hit.addEventListener('blur', hide);
  hit.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowRight') focusIdx = Math.min(focusIdx + 1, ref.xs.length - 1);
    else if (ev.key === 'ArrowLeft') focusIdx = Math.max(focusIdx - 1, 0);
    else return;
    ev.preventDefault();
    show(focusIdx);
  });
}

function nearest(xs: readonly number[], x: number): number {
  let best = 0, bd = Infinity;
  for (let i = 0; i < xs.length; i++) {
    const d = Math.abs(xs[i]! - x);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
