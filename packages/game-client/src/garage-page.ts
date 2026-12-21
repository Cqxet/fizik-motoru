/**
 * Garaj sayfası (Aşama 8; Aşama 10'da canlı 3B görünüm). Bütün kurallar garage/*.ts ve tuning-system'dedir;
 * bu dosya yalnızca durumu gösterir ve düğmeleri o işlevlere bağlar.
 * Her değişiklikten sonra garaj localStorage'a yazılır.
 */
import { toMm } from '@ccs/units';
import {
  DISCIPLINES,
  DISCIPLINE_NAMES,
  currentSetup,
  describeAdjustability,
  disciplinePreset,
  type DisciplineId,
  type SetupProfile,
} from '@ccs/tuning-system';
import { PART_CATEGORIES, type PartCategory } from '@ccs/vehicle-data';
import {
  GarageError,
  RESALE_FRACTION,
  availableCount,
  buyPart,
  createBuild,
  deleteBuild,
  duplicateBuild,
  findBuild,
  installPart,
  newGarage,
  ownedCount,
  partPrice,
  removePart,
  renameBuild,
  resolveBuild,
  sellPart,
  setActiveBuild,
  setSetup,
  type GarageState,
} from './garage/garage.ts';
import { defaultGarageContext, loadGarage, saveGarage, setupControls } from './garage/context.ts';
import { compareResults, evaluateDiscipline, type DisciplineResult } from './garage/disciplines.ts';
import { SaveFormatError, parseGarage, serializeGarage } from './garage/persistence.ts';
import { defaultWheelSpec } from './garage/context.ts';
import { computeStaticPose, type StaticPose } from './garage/static-pose.ts';
import { compareIndicators, indicators, visualState, type Indicator } from './garage/visual-state.ts';
import { GarageView, type CameraPreset } from './garage/garage-view.ts';
import { MODEL_URL_PATH } from './garage/model-contract.ts';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const eur = (v: number): string => `${Math.round(v).toLocaleString('tr-TR')} €`;

const CATEGORY_NAMES: Record<PartCategory, string> = {
  engine: 'Motor', drivetrain: 'Aktarma', suspension: 'Süspansiyon', 'wheels-tires': 'Jant ve lastik', brakes: 'Fren', aero: 'Aerodinamik', chassis: 'Şasi ve ağırlık',
};

const ctx = defaultGarageContext();
const loaded = loadGarage(localStorage, ctx);
let state: GarageState = loaded.state;
/** Kaydedilmemiş (kaydırıcıyla değiştirilen) ayar; null: kayıtlı ayar. */
let draft: SetupProfile | null = null;
let lastResult: DisciplineResult | null = null;
let prevResult: DisciplineResult | null = null;
let rationale: readonly string[] = [];

const messages: Array<{ text: string; bad: boolean }> = [];
function say(text: string, bad = false): void {
  messages.unshift({ text, bad });
  messages.length = Math.min(messages.length, 4);
  $('messages').innerHTML = messages.map((m) => `<div class="${m.bad ? 'bad' : 'ok'}">${esc(m.text).replace(/\n/g, '<br>')}</div>`).join('');
}
if (loaded.error) say(`Kayıtlı garaj okunamadı, yeni garaj açıldı (eski kayıt silinmedi; "Garajı indir" üzerine yazar): ${loaded.error}`, true);
for (const w of loaded.warnings) say(w, true);

function commit(next: GarageState, msg?: string): void {
  state = next;
  saveGarage(localStorage, state);
  if (msg) say(msg);
  render();
}

function attempt(fn: () => void): void {
  try { fn(); } catch (e) {
    if (e instanceof GarageError || e instanceof SaveFormatError) say(e.message, true);
    else { say(`Beklenmeyen hata: ${(e as Error).message}`, true); console.error(e); }
  }
}

const active = () => findBuild(state, state.activeBuildId!);

// ---------------------------------------------------------- çizim

function renderHeader(): void {
  const sel = $<HTMLSelectElement>('build');
  sel.innerHTML = state.builds.map((b) => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('');
  sel.value = state.activeBuildId!;
  $('budget').textContent = eur(state.budgetEur);
}

function renderTiles(): void {
  const { build } = resolveBuild(active(), ctx);
  const r = build.report;
  const t = (label: string, value: string, sub = '') => `<div class="tile"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;
  $('tiles').innerHTML = [
    t('Kütle (DIN, sürücüsüz)', `${r.massProperties.mass.toFixed(1)} kg`, `${r.massDelta >= 0 ? '+' : ''}${r.massDelta.toFixed(1)} kg seriye göre`),
    t('Ön aks payı', `%${(100 * r.frontWeightFraction).toFixed(1)}`),
    t('Kütle merkezi yüksekliği', `${toMm(r.massProperties.centerOfMass.z).toFixed(0)} mm`),
    t('Takılı parça', `${active().parts.length}`),
  ].join('');
}

function renderCatalog(): void {
  const installed = new Set(active().parts);
  let html = '<tr><th>Parça</th><th class="num">Fiyat</th><th class="num">Sahip / boşta</th><th></th></tr>';
  for (const cat of PART_CATEGORIES) {
    const parts = [...ctx.catalog.values()].filter((p) => p.category === cat);
    if (parts.length === 0) continue;
    html += `<tr><td colspan="4" class="cat">${CATEGORY_NAMES[cat]}</td></tr>`;
    for (const p of parts) {
      const price = partPrice(p);
      const owned = ownedCount(state, p.id), free = availableCount(state, p.id);
      const btn = (act: string, label: string, disabled = false) => `<button data-act="${act}" data-id="${esc(p.id)}"${disabled ? ' disabled' : ''}>${label}</button>`;
      html += `<tr><td>${esc(p.name)}<div class="sub">${esc(p.slot)}</div></td>`
        + `<td class="num">${price === null ? '—' : eur(price)}</td>`
        + `<td class="num">${owned} / ${free}</td><td>`
        + btn('buy', 'Satın al', price === null || price > state.budgetEur)
        + btn('sell', `Sat (${price === null ? '—' : eur(price * RESALE_FRACTION)})`, free < 1)
        + btn('install', installed.has(p.id) ? 'Takılı' : 'Tak', installed.has(p.id) || free < 1)
        + '</td></tr>';
    }
  }
  $('catalog').innerHTML = html;
}

function renderInstalled(): void {
  const b = active();
  const { build } = resolveBuild(b, ctx);
  $('installed').innerHTML = b.parts.length === 0
    ? '<tr><td>Seri araç: takılı parça yok.</td></tr>'
    : b.parts.map((id) => `<tr><td>${esc(ctx.catalog.get(id)!.name)}</td><td><button data-act="remove" data-id="${esc(id)}">Sök</button></td></tr>`).join('');
  $('notmodeled').innerHTML = build.report.notModeled.map((n) => `<li>Modellenmedi — ${esc(n)}</li>`).join('');
  $('adjustability').innerHTML = describeAdjustability(build.adjustability).map((s) => `<li>${esc(s)}</li>`).join('');
}

function renderControls(): void {
  const b = active();
  const { build } = resolveBuild(b, ctx);
  const shown = currentSetup(build);
  const s = draft ?? b.setup;
  const host = $('controls');
  host.innerHTML = '';
  for (const c of setupControls(build)) {
    const v = s[c.axle][c.key] ?? shown[c.axle][c.key]!;
    const row = document.createElement('div');
    row.className = 'ctl';
    row.innerHTML = `<label for="ctl-${c.path}">${esc(c.label)}</label><input type="range" id="ctl-${c.path}" min="0" max="${c.steps}" step="1" value="${c.indexOf(v)}"><span>${esc(c.format(v))}</span>`;
    const input = row.querySelector('input')!, out = row.querySelector('span')!;
    input.addEventListener('input', () => {
      const val = c.valueAt(Number(input.value));
      out.textContent = c.format(val);
      const base = draft ?? b.setup;
      draft = { ...base, [c.axle]: { ...base[c.axle], [c.key]: val } };
      $('save-setup').hidden = false;
      scheduleLive(60);
    });
    host.append(row);
  }
  const save = document.createElement('button');
  save.id = 'save-setup';
  save.textContent = 'Ayarı kaydet';
  save.hidden = draft === null;
  save.addEventListener('click', () => attempt(() => { const d = draft!; draft = null; commit(setSetup(state, ctx, b.id, d), 'Ayar kaydedildi.'); }));
  host.append(save);
  $('rationale').innerHTML = rationale.map((r) => `<li>${esc(r)}</li>`).join('');
}

function fmtMetric(v: number | null, d: number): string {
  return v === null ? '—' : v.toFixed(d);
}

function renderMetrics(): void {
  if (!lastResult) { $('metrics').innerHTML = ''; return; }
  const cmp = prevResult && prevResult.discipline === lastResult.discipline ? compareResults(prevResult, lastResult) : null;
  $('metrics').innerHTML = '<tr><th>Ölçüt</th><th class="num">Değer</th><th class="num">Önceki ölçüme göre</th></tr>'
    + lastResult.metrics.map((m, i) => {
      const c = cmp?.[i];
      const delta = c && c.change !== null ? `<span class="${c.improved === null ? '' : c.improved ? 'ok' : 'bad'}">${c.change >= 0 ? '+' : ''}${c.change.toFixed(m.decimals)}</span>` : '';
      return `<tr><td>${esc(m.label)}</td><td class="num">${fmtMetric(m.value, m.decimals)} ${esc(m.unit)}</td><td class="num">${delta}</td></tr>`;
    }).join('');
}

// ---------------------------------------------------------- canlı 3B görünüm

const wheelSpec = defaultWheelSpec();
const view = new GarageView($('view'), {
  loads: [$('tag-0'), $('tag-1'), $('tag-2'), $('tag-3')],
  com: $('tag-com'),
});
interface Shown { readonly key: string; readonly pose: StaticPose; readonly indicators: readonly Indicator[] }
let shown: Shown | null = null;
let before: Shown | null = null;
const poseCache = new Map<string, StaticPose>();
let liveTimer: ReturnType<typeof setTimeout> | null = null;

/** Gösterilen kurulumun (taslak ayar dahil) duruşunu fizikten hesaplar ve görünümü günceller. */
function refreshLive(): void {
  liveTimer = null;
  const saved = active();
  const setup = draft ?? saved.setup;
  const key = JSON.stringify([saved.baseVehicleId, saved.parts, setup.front, setup.rear]);
  if (shown && shown.key === key) return;
  let resolved;
  try { resolved = resolveBuild({ ...saved, setup }, ctx); } catch (e) { $('status3d').textContent = `Görünüm güncellenemedi: ${(e as Error).message}`; return; }
  const t0 = performance.now();
  let pose = poseCache.get(key);
  if (!pose) {
    pose = computeStaticPose(resolved.params);
    poseCache.set(key, pose);
    if (poseCache.size > 64) poseCache.delete(poseCache.keys().next().value!);
  }
  const parts = saved.parts.map((id) => ctx.catalog.get(id)!);
  const visual = visualState(resolved.params, parts, wheelSpec);
  const ind = indicators(resolved.build, resolved.params, setup, visual, pose);
  if (shown) before = shown;
  shown = { key, pose, indicators: ind };
  view.update(visual, pose, before?.pose ?? null);
  $('status3d').textContent = `Fizik duruşu ${(performance.now() - t0).toFixed(0)} ms${draft ? ' · kaydedilmemiş ayar' : ''}`;
  renderIndicators();
}

function scheduleLive(delayMs = 0): void {
  if (liveTimer !== null) clearTimeout(liveTimer);
  liveTimer = setTimeout(refreshLive, delayMs);
}

const GROUP_NAMES: Record<Indicator['group'], string> = { 'duruş': 'Duruş (fizikten ölçülen)', 'süspansiyon': 'Süspansiyon', lastik: 'Jant ve lastik', aktarma: 'Aktarma', aero: 'Aerodinamik' };

function renderIndicators(): void {
  if (!shown) return;
  const cmp = before ? compareIndicators(before.indicators, shown.indicators) : null;
  $('compare-note').textContent = before ? '— mavi: son değişiklikte değişenler (fark son sütunda)' : '';
  let html = '';
  let group = '';
  const order = Object.keys(GROUP_NAMES);
  const sorted = [...shown.indicators].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
  for (const i of sorted) {
    if (i.group !== group) { group = i.group; html += `<tr><td colspan="3" class="grp">${GROUP_NAMES[i.group]}</td></tr>`; }
    const c = cmp?.get(i.id);
    const delta = c?.changed ? (c.delta !== null ? `${c.delta >= 0 ? '+' : ''}${c.delta.toFixed(i.decimals)} ${esc(i.unit)}` : 'değişti') : '';
    html += `<tr class="${c?.changed ? 'changed' : ''}"><td>${esc(i.label)}</td><td class="num${i.text.length > 22 ? ' wrap' : ''}">${esc(i.text)}</td><td class="num delta">${delta}</td></tr>`;
  }
  $('indicators').innerHTML = html;
}

for (const b of document.querySelectorAll<HTMLButtonElement>('#view [data-cam]')) {
  b.addEventListener('click', () => view.setCamera(b.dataset['cam'] as CameraPreset));
}
$<HTMLInputElement>('opt-ghost').addEventListener('change', (ev) => { view.showGhost = (ev.target as HTMLInputElement).checked; view.redraw(); });
$<HTMLInputElement>('opt-loads').addEventListener('change', (ev) => { view.showLoads = (ev.target as HTMLInputElement).checked; view.redraw(); });
$<HTMLInputElement>('opt-xray').addEventListener('change', (ev) => view.setXray((ev.target as HTMLInputElement).checked));
// Model yüklenmeden gelen güncelleme görünümde bekletilir ve yüklenince çizilir.
view.load(`${import.meta.env.BASE_URL}${MODEL_URL_PATH}`)
  .catch((e: Error) => { $('status3d').textContent = `Model yüklenemedi: ${e.message}`; console.error(e); });

function render(): void {
  renderHeader();
  renderTiles();
  renderCatalog();
  renderInstalled();
  renderControls();
  renderMetrics();
  scheduleLive();
}

// ---------------------------------------------------------- olaylar

$('catalog').addEventListener('click', (ev) => {
  const t = (ev.target as HTMLElement).closest('button');
  if (!t) return;
  const id = t.dataset['id']!, act = t.dataset['act'];
  const name = ctx.catalog.get(id)?.name ?? id;
  attempt(() => {
    if (act === 'buy') commit(buyPart(state, ctx, id), `${name} satın alındı.`);
    else if (act === 'sell') commit(sellPart(state, ctx, id), `${name} satıldı.`);
    else if (act === 'install') {
      const r = installPart(state, ctx, state.activeBuildId!, id);
      draft = null;
      const extra = [r.replaced ? `${ctx.catalog.get(r.replaced)!.name} söküldü.` : '', r.droppedSetup.length ? `Artık geçersiz ayarlar çıkarıldı: ${r.droppedSetup.join(', ')}.` : ''].filter(Boolean).join(' ');
      commit(r.state, `${name} takıldı. ${extra}`.trim());
    }
  });
});

$('installed').addEventListener('click', (ev) => {
  const t = (ev.target as HTMLElement).closest('button');
  if (!t) return;
  const id = t.dataset['id']!;
  attempt(() => {
    const r = removePart(state, ctx, state.activeBuildId!, id);
    draft = null;
    commit(r.state, `${ctx.catalog.get(id)!.name} söküldü.${r.droppedSetup.length ? ` Artık geçersiz ayarlar çıkarıldı: ${r.droppedSetup.join(', ')}.` : ''}`);
  });
});

$<HTMLSelectElement>('build').addEventListener('change', (ev) => {
  draft = null; rationale = []; lastResult = null; prevResult = null;
  attempt(() => commit(setActiveBuild(state, (ev.target as HTMLSelectElement).value)));
});
$('new').addEventListener('click', () => attempt(() => {
  const name = prompt('Yeni kurulumun adı', 'Yeni kurulum');
  if (name === null) return;
  const baseId = [...ctx.bases.keys()][0]!;
  draft = null;
  commit(createBuild(state, ctx, baseId, name), 'Seri araçla yeni kurulum açıldı.');
}));
$('dup').addEventListener('click', () => attempt(() => {
  const r = duplicateBuild(state, state.activeBuildId!);
  draft = null;
  commit(r.state, r.skippedParts.length ? `Kopyalandı. Envanterde boşta olmayan parçalar kopyaya takılmadı: ${r.skippedParts.join(', ')}.` : 'Kurulum kopyalandı.');
}));
$('rename').addEventListener('click', () => attempt(() => {
  const name = prompt('Kurulumun adı', active().name);
  if (name !== null) commit(renameBuild(state, state.activeBuildId!, name));
}));
$('delete').addEventListener('click', () => attempt(() => {
  if (confirm(`"${active().name}" silinsin mi? Takılı parçalar envanterde kalır.`)) { draft = null; commit(deleteBuild(state, state.activeBuildId!), 'Kurulum silindi.'); }
}));
$('reset').addEventListener('click', () => {
  if (confirm('Garaj sıfırlansın mı? Bütün kurulumlar, envanter ve bütçe başlangıca döner.')) { draft = null; commit(newGarage(ctx), 'Garaj sıfırlandı.'); }
});
$('export').addEventListener('click', () => {
  const blob = new Blob([serializeGarage(state)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'garaj.json';
  a.click();
  URL.revokeObjectURL(a.href);
});
$<HTMLInputElement>('import').addEventListener('change', async (ev) => {
  const f = (ev.target as HTMLInputElement).files?.[0];
  if (!f) return;
  const text = await f.text();
  attempt(() => {
    const r = parseGarage(text, ctx);
    draft = null;
    commit(r.value, 'Garaj yüklendi.');
    for (const w of r.warnings) say(w, true);
  });
  (ev.target as HTMLInputElement).value = '';
});

const presetSel = $<HTMLSelectElement>('preset');
const disciplineSel = $<HTMLSelectElement>('discipline');
for (const d of DISCIPLINES) { presetSel.add(new Option(DISCIPLINE_NAMES[d], d)); disciplineSel.add(new Option(DISCIPLINE_NAMES[d], d)); }
presetSel.value = 'track';
disciplineSel.value = 'track';

$('apply-preset').addEventListener('click', () => attempt(() => {
  const { build } = resolveBuild(active(), ctx);
  const p = disciplinePreset(presetSel.value as DisciplineId, build);
  draft = p.setup;
  rationale = p.rationale;
  renderControls();
  scheduleLive();
  $('save-setup').hidden = false;
  say('Hazır ayar kaydırıcılara yüklendi; "Ayarı kaydet" ile kurulumda saklanır.');
}));
$('stock-setup').addEventListener('click', () => attempt(() => {
  const { build } = resolveBuild({ ...active(), setup: { ...active().setup, front: {}, rear: {} } }, ctx);
  draft = currentSetup(build, 'Kurulum değerleri');
  rationale = [];
  renderControls();
  scheduleLive();
  $('save-setup').hidden = false;
}));

$('measure').addEventListener('click', () => {
  const status = $('measure-status');
  status.textContent = 'Ölçülüyor… (birkaç saniye sürebilir)';
  const b = draft ? { ...active(), setup: draft } : active();
  // Ölçüm eşzamanlı çalışır; durum metninin çizilmesi için bir kare bekle.
  setTimeout(() => attempt(() => {
    const { params } = resolveBuild(b, ctx);
    const t0 = performance.now();
    const r = evaluateDiscipline(disciplineSel.value as DisciplineId, params);
    prevResult = lastResult;
    lastResult = r;
    status.textContent = `${((performance.now() - t0) / 1000).toFixed(1)} s sürdü${draft ? ' (kaydedilmemiş ayarla)' : ''}.`;
    renderMetrics();
  }), 30);
});

render();
