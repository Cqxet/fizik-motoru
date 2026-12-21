/**
 * Aşama 2 inceleme sayfası: motor dinamometresi ve kaymasız hızlanma.
 * Hesaplar @ccs/dyno ve @ccs/physics-core ile tarayıcıda yapılır.
 */
import { ISA_SEA_LEVEL, type AmbientConditions } from '@ccs/physics-core';
import {
  accelerationRun,
  peak,
  radToRpm,
  rpmToRad,
  steadyDynoSweep,
  syntheticDrivetrain,
  syntheticEngine,
  syntheticRoadLoad,
} from '@ccs/dyno';
import { renderLineChart, type Series } from './charts/line-chart.ts';

const AMBIENTS: Record<string, { name: string; amb: AmbientConditions }> = {
  isa: { name: 'ISA deniz seviyesi', amb: ISA_SEA_LEVEL },
  alt2000: { name: '2000 m rakım', amb: { pressure: 79_495, temperature: 275.15 } },
  hot: { name: 'Sıcak gün 40 °C', amb: { pressure: 101_325, temperature: 313.15 } },
};

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const engine = syntheticEngine();
const rpmGrid = Array.from({ length: 66 }, (_, i) => 1000 + i * 100);

function tile(label: string, value: string, sub: string): HTMLElement {
  const t = document.createElement('div');
  t.className = 'tile';
  const l = document.createElement('div'); l.className = 'label'; l.textContent = label;
  const v = document.createElement('div'); v.className = 'value'; v.textContent = value;
  const s = document.createElement('div'); s.className = 'sub'; s.textContent = sub;
  t.append(l, v, s);
  return t;
}

function compute(): void {
  const t0 = performance.now();
  const ambKey = $<HTMLSelectElement>('ambient').value;
  const throttle = Number($<HTMLSelectElement>('throttle').value);
  const shiftRpm = Number($<HTMLSelectElement>('shift').value);
  const sel = AMBIENTS[ambKey]!;
  const omegas = rpmGrid.map(rpmToRad);

  const main = steadyDynoSweep(engine, sel.amb, omegas, throttle);
  const compare = ambKey !== 'isa' || throttle !== 1;
  const ref = compare ? steadyDynoSweep(engine, ISA_SEA_LEVEL, omegas, 1) : null;
  const mainName = `${sel.name}, gaz %${Math.round(throttle * 100)}`;

  const torqueSeries: Series[] = [];
  const powerSeries: Series[] = [];
  if (ref) {
    torqueSeries.push({ name: 'Referans: ISA, tam gaz', label: 'Referans', color: 'var(--series-1)', xs: rpmGrid, ys: ref.map((p) => p.torque) });
    powerSeries.push({ name: 'Referans: ISA, tam gaz', label: 'Referans', color: 'var(--series-1)', xs: rpmGrid, ys: ref.map((p) => p.power / 1e3) });
  }
  const c = ref ? 'var(--series-2)' : 'var(--series-1)';
  torqueSeries.push({ name: mainName, label: 'Seçili', color: c, xs: rpmGrid, ys: main.map((p) => p.torque) });
  powerSeries.push({ name: mainName, label: 'Seçili', color: c, xs: rpmGrid, ys: main.map((p) => p.power / 1e3) });

  const fmtRpm = (x: number): string => x.toFixed(0);
  renderLineChart($('chart-torque'), torqueSeries, { title: 'Fren torku', xLabel: 'Motor devri, rpm', yLabel: 'Tork, N·m', formatX: fmtRpm, formatY: (y) => y.toFixed(0), includeZero: true });
  renderLineChart($('chart-power'), powerSeries, { title: 'Fren gücü', xLabel: 'Motor devri, rpm', yLabel: 'Güç, kW', formatX: fmtRpm, formatY: (y) => y.toFixed(0), includeZero: true });

  // Tablo
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  for (const h of ['rpm', 'tork N·m', 'güç kW', 'BMEP bar', 'BSFC g/kWh', 'manifold kPa', 'hava g/s', 'λ']) {
    const th = document.createElement('th'); th.textContent = h; head.appendChild(th);
  }
  const body = table.createTBody();
  main.forEach((p, i) => {
    if (i % 5 !== 0 && i !== main.length - 1) return;
    const r = body.insertRow();
    for (const v of [radToRpm(p.omega).toFixed(0), p.torque.toFixed(1), (p.power / 1e3).toFixed(1), (p.bmep / 1e5).toFixed(2),
      Number.isFinite(p.bsfc) ? (p.bsfc * 3.6e9).toFixed(0) : '—', (p.manifoldPressure / 1e3).toFixed(1), (p.airMassFlow * 1e3).toFixed(1), p.lambda.toFixed(2)]) {
      r.insertCell().textContent = v;
    }
  });
  $('dyno-table').replaceChildren(table);

  // Hızlanma (her zaman tam gaz, seçili ortam)
  const run = accelerationRun(engine, syntheticDrivetrain(), syntheticRoadLoad(), {
    launchSpeed: rpmToRad(3500), clutchRelease: 0.6, shiftSpeed: rpmToRad(shiftRpm), shiftTime: 0.25,
  }, { ambient: sel.amb, duration: 30 });
  const ts = run.samples.map((s) => s.t);
  renderLineChart($('chart-speed'), [{ name: 'Hız', color: 'var(--series-1)', xs: ts, ys: run.samples.map((s) => s.speed * 3.6) }],
    { title: 'Araç hızı', xLabel: 'Zaman, s', yLabel: 'Hız, km/h', formatX: (x) => x.toFixed(1), formatY: (y) => y.toFixed(0), includeZero: true });
  renderLineChart($('chart-rpm'), [{ name: 'Motor devri', color: 'var(--series-1)', xs: ts, ys: run.samples.map((s) => radToRpm(s.engineSpeed)) }],
    { title: 'Motor devri (vites değişimleri görünür)', xLabel: 'Zaman, s', yLabel: 'Devir, rpm', formatX: (x) => x.toFixed(1), formatY: (y) => y.toFixed(0), includeZero: true });

  const pt = peak(main, 'torque'), pp = peak(main, 'power');
  $('tiles').replaceChildren(
    tile('En yüksek tork', `${pt.torque.toFixed(0)} N·m`, `${radToRpm(pt.omega).toFixed(0)} rpm · ${mainName}`),
    tile('En yüksek güç', `${(pp.power / 1e3).toFixed(1)} kW`, `${radToRpm(pp.omega).toFixed(0)} rpm · ${(pp.power / 745.7).toFixed(0)} hp`),
    tile('0–100 km/h', Number.isFinite(run.timeTo100) ? `${run.timeTo100.toFixed(2)} s` : '—', 'kaymasız, lastik modeli yok'),
    tile('Çeyrek mil (402 m)', Number.isFinite(run.quarterMileTime) ? `${run.quarterMileTime.toFixed(2)} s` : '—', `30 s sonunda ${(run.samples.at(-1)!.speed * 3.6).toFixed(0)} km/h`),
  );
  $('status').textContent = `hesap süresi ${(performance.now() - t0).toFixed(0)} ms (30 s simülasyon @ 240 Hz + ${rpmGrid.length * (ref ? 2 : 1)} dyno noktası)`;
}

for (const id of ['ambient', 'throttle', 'shift']) $(id).addEventListener('change', compute);
$('run').addEventListener('click', compute);
let resizeTimer = 0;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = window.setTimeout(compute, 150); });
compute();
