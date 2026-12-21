/**
 * Aşama 3 inceleme sayfası: süspansiyon, lastikler ve araç dinamiği.
 *
 * Döngü (main.ts ile aynı ilke): gerçek kare süresi → World.advance sabit
 * 240 Hz adımlarla fiziği ilerletir → görsel, fizik durumundan interpolasyonla
 * çizilir. Senaryo sürücüsü yalnızca kontrol girdisi üretir.
 */
import * as THREE from 'three';
import { COMPOUNDS, SURFACES, Vec3, Vehicle, World, type CompoundParams, type SurfaceParams, type VehicleParams } from '@ccs/physics-core';
import { syntheticVehicle } from '@ccs/dyno';
import { e46M3EuModel } from '@ccs/vehicle-data';
import { TelemetryRecorder, standardVehicleChannels } from '@ccs/telemetry';
import { toBar, toCelsius } from '@ccs/units';
import { defaultGarageContext, loadGarage } from './garage/context.ts';
import { findBuild, resolveBuild } from './garage/garage.ts';
import { DEFAULT_KEY_MAP, DriverInput, GEAR_DOWN_KEY, GEAR_UP_KEY, defaultDriverInputParams } from './input/driver-input.ts';
import { renderLineChart, type Series } from './charts/line-chart.ts';
import { physicsToThreePosition } from './rendering/coords.ts';
import { TelemetryRing } from './telemetry/ring-buffer.ts';
import { buildTerrain, VehicleVisual } from './scenes/vehicle-scene.ts';
import { loadCarModel, type CarModelAsset } from './scenes/car-rig.ts';
import { MODEL_URL_PATH } from './garage/model-contract.ts';
import { defaultWheelSpec } from './garage/context.ts';
import { visualState } from './garage/visual-state.ts';
import type { PartDefinition } from '@ccs/vehicle-data';
import { createScenarios, type KeyState, type Scenario } from './scenes/vehicle-scenarios.ts';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const RAD2DEG = 180 / Math.PI;
const G = 9.80665;
const WHEELS = ['FL', 'FR', 'RL', 'RR'] as const;
const WHEEL_NAMES = ['Sol ön', 'Sağ ön', 'Sol arka', 'Sağ arka'] as const;
const COLORS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)'] as const;
const SURFACE_COLORS: Record<string, number> = { dryAsphalt: 0x8a8f96, wetAsphalt: 0x5d6873, gravel: 0x9b8f7a, grass: 0x5f8a4e, dirt: 0x8a6c4b };

// ---- Seçimler ----
const scenarios = createScenarios();
const scenarioSel = $<HTMLSelectElement>('scenario');
for (const s of scenarios) scenarioSel.add(new Option(s.name, s.id));
scenarioSel.value = 'circle';
const surfaceSel = $<HTMLSelectElement>('surface');
const compoundSel = $<HTMLSelectElement>('compound');
const vehicleSel = $<HTMLSelectElement>('vehicle');
const speedSel = $<HTMLSelectElement>('speed');
const cameraSel = $<HTMLSelectElement>('camera');
const forcesChk = $<HTMLInputElement>('forces');
const xrayChk = $<HTMLInputElement>('xray');
const pauseBtn = $<HTMLButtonElement>('pause');

// ---- Three.js ----
const viewport = $('viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
viewport.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0c0e10);
scene.fog = new THREE.Fog(0x0c0e10, 60, 180);
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2a2a, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 2.0);
sun.position.set(30, 60, 20);
scene.add(sun);

function resize(): void {
  const w = viewport.clientWidth, h = viewport.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---- Simülasyon durumu ----
interface Sim {
  world: World;
  veh: Vehicle;
  visual: VehicleVisual;
  terrain: THREE.Mesh;
  scenario: Scenario;
  t0: number;
  ring: TelemetryRing;
  qRing: TelemetryRing;
  prevV: Vec3;
  ax: number;
  ay: number;
}

const keys: KeyState = { throttle: false, left: false, right: false, clutch: false };
let selectedGear = 0;
let driver: DriverInput;
let recorder: TelemetryRecorder<Vehicle>;
let sim: Sim;
let paused = false;
let stepTimeAcc = 0, stepCountAcc = 0, iterAcc = 0, iterMax = 0;

let e46Cache: VehicleParams | null = null;
/** Garaj kurulumunun takılı parçaları (görünür düğümler için); diğer araçlarda boş. */
let currentParts: PartDefinition[] = [];
/** Araç modeli (Aşama 10); yüklenene kadar kutu gövde çizilir. */
let carAsset: CarModelAsset | null = null;
/** Garajdaki (localStorage) etkin kurulum: parçalar + ayar. Okunamazsa seri E46 ve uyarı. */
function garageParams(): VehicleParams {
  const ctx = defaultGarageContext();
  const g = loadGarage(localStorage, ctx);
  const saved = findBuild(g.state, g.state.activeBuildId!);
  const note = g.error ? ` Garaj kaydı okunamadı (${g.error}); seri kurulum kullanılıyor.` : g.warnings.length ? ` Kayıt uyarıları: ${g.warnings.join(' ')}` : '';
  $('build-info').textContent = `Garaj kurulumu: ${saved.name} (${saved.parts.length} parça).${note}`;
  currentParts = saved.parts.map((id) => ctx.catalog.get(id)!);
  return resolveBuild(saved, ctx).params;
}
function vehicleParams(compound: CompoundParams | null): VehicleParams {
  // E46 modeli kurulumda motor kalibrasyonu yapar; bir kez kurulup saklanır.
  if (vehicleSel.value !== 'garage') { $('build-info').textContent = ''; currentParts = []; }
  const base = vehicleSel.value === 'garage' ? garageParams()
    : vehicleSel.value === 'e46' ? (e46Cache ??= e46M3EuModel().params) : syntheticVehicle();
  // "Kurulumdaki": aracın kendi lastik hamurları (garajda takılı lastikler) korunur.
  return compound ? { ...base, compounds: [compound, compound, compound, compound] } : base;
}
if (new URLSearchParams(location.search).get('vehicle') === 'garage') {
  vehicleSel.value = 'garage';
  compoundSel.value = 'build';
  scenarioSel.value = 'track';
}

function createSim(): Sim {
  const scenario = scenarios.find((s) => s.id === scenarioSel.value)!;
  const surface = SURFACES[surfaceSel.value as keyof typeof SURFACES] as SurfaceParams;
  const compound = compoundSel.value === 'build' ? null : COMPOUNDS[compoundSel.value as keyof typeof COMPOUNDS] as CompoundParams;
  const ground = scenario.ground(surface);
  const world = new World({ invariantPolicy: 'halt', maxStepsPerFrame: 64 });
  const params = vehicleParams(compound);
  const veh = new Vehicle(params, ground);
  driver = new DriverInput(defaultDriverInputParams(params.steering.maxSteeringWheelAngle, params.drivetrain.gearbox.ratios.length));
  const t0 = world.time;
  recorder = new TelemetryRecorder(veh, standardVehicleChannels(), 50);
  // Kuvvet üreticileri kayıt sırasıyla çağrılır: sürücü kontrolü aracın
  // adımından ÖNCE, çözücü istatistiği SONRA.
  world.addForceGenerator((w) => {
    veh.controls = {
      throttle: 0, clutch: 0, gear: 0, ignition: false, starter: false, steering: 0, brake: 0, handbrake: 0,
      ...scenario.control({ veh, t: w.time - t0, dt: w.dt, keys, selectedGear, driver }),
    };
  });
  veh.attach(world);
  world.addForceGenerator(() => {
    iterAcc += veh.lastSolve.iterations;
    iterMax = Math.max(iterMax, veh.lastSolve.iterations);
  });
  // Telemetri fizik adımına bağlı, 120 Hz: kısa olaylar (tümsek ~70 ms) kare hızından bağımsız yakalanır.
  world.addForceGenerator((w) => { if (w.stepCount % 2 === 0) record(2 * w.dt); });
  // Tam telemetri (CSV), 50 Hz, fizik saatine bağlı.
  world.addForceGenerator((w) => { recorder.step(w.dt); });
  veh.placeOnGround(0, 0, 0);
  veh.controls = { throttle: 0, clutch: 0, gear: 0, ignition: false, starter: false, steering: 0, brake: 0, handbrake: 0 };
  if (scenario.id === 'free') selectedGear = 0;
  scenario.setup(veh);
  const visual = makeVisual(veh);
  const terrain = buildTerrain(ground, scenario.terrain, SURFACE_COLORS[surfaceSel.value] ?? 0x8a8f96);
  scene.add(terrain, visual.group);
  $('desc').textContent = scenario.description;
  $('hint').textContent = scenario.id === 'free' || scenario.id === 'track'
    ? 'W gaz · S fren · A/D direksiyon · Q/E vites · Boşluk debriyaj · X el freni · sahneye tıklayıp klavyeyi kullanın'
    : 'Duraklatınca grafiklerin üzerine gelerek değer okuyabilirsiniz';
  return { world, veh, visual, terrain, scenario, t0, ring: new TelemetryRing(1200, 17), qRing: new TelemetryRing(1200, 4), prevV: veh.body.linearVelocity.clone(), ax: 0, ay: 0 };
}

function makeVisual(veh: Vehicle): VehicleVisual {
  const v = new VehicleVisual(veh, carAsset ? { asset: carAsset, visual: visualState(veh.params, currentParts, defaultWheelSpec()) } : null);
  v.showForces = forcesChk.checked;
  v.setXray(xrayChk.checked);
  return v;
}

function disposeSim(s: Sim): void {
  scene.remove(s.terrain, s.visual.group);
  s.visual.dispose();
  s.terrain.geometry.dispose();
  const mat = s.terrain.material as THREE.MeshStandardMaterial;
  mat.map?.dispose();
  mat.dispose();
}

function reset(): void {
  if (sim) disposeSim(sim);
  sim = createSim();
  stepTimeAcc = stepCountAcc = iterAcc = iterMax = 0;
}

for (const el of [scenarioSel, surfaceSel, compoundSel, vehicleSel]) el.addEventListener('change', reset);
$('csv').addEventListener('click', () => {
  const blob = new Blob([recorder.toCSV()], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `telemetri-${sim.scenario.id}-${vehicleSel.value}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
});
$('reset').addEventListener('click', reset);
forcesChk.addEventListener('change', () => { sim.visual.showForces = forcesChk.checked; });
xrayChk.addEventListener('change', () => sim.visual.setXray(xrayChk.checked));
// Model gelince yalnızca görsel değişir; fizik ve telemetri sürer.
loadCarModel(`${import.meta.env.BASE_URL}${MODEL_URL_PATH}`).then((asset) => {
  carAsset = asset;
  scene.remove(sim.visual.group);
  sim.visual.dispose();
  sim.visual = makeVisual(sim.veh);
  scene.add(sim.visual.group);
}).catch((e: Error) => { $('build-info').textContent += ` Araç modeli yüklenemedi (${e.message}); kutu gövde gösteriliyor.`; console.error(e); });
pauseBtn.addEventListener('click', () => {
  paused = !paused;
  pauseBtn.textContent = paused ? 'Devam' : 'Duraklat';
});

// ---- Klavye (serbest sürüş) ----
const keyMap: Record<string, keyof KeyState> = { KeyW: 'throttle', ArrowUp: 'throttle', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'clutch' };
window.addEventListener('keydown', (e) => {
  if (sim.scenario.id !== 'free' && sim.scenario.id !== 'track') return;
  const k = keyMap[e.code];
  if (k) { keys[k] = true; }
  const d = DEFAULT_KEY_MAP[e.code];
  if (d) { driver.keys[d] = true; e.preventDefault(); }
  if (e.code === GEAR_UP_KEY && !e.repeat) driver.shiftUp();
  if (e.code === GEAR_DOWN_KEY && !e.repeat) driver.shiftDown();
  selectedGear = driver.gear;
});
window.addEventListener('keyup', (e) => {
  const k = keyMap[e.code];
  if (k) keys[k] = false;
  const d = DEFAULT_KEY_MAP[e.code];
  if (d) driver.keys[d] = false;
});

// ---- Telemetri ----
const sample = new Float64Array(17);
const fwd = new Vec3(), left = new Vec3();
function record(frameSeconds: number): void {
  if (!sim) return;
  const { veh, world } = sim;
  const b = veh.body;
  const v = b.linearVelocity;
  if (frameSeconds > 0) {
    const dvx = (v.x - sim.prevV.x) / frameSeconds, dvy = (v.y - sim.prevV.y) / frameSeconds;
    b.vectorToWorld(fwd.set(1, 0, 0), fwd);
    b.vectorToWorld(left.set(0, 1, 0), left);
    const k = Math.min(frameSeconds / 0.1, 1); // ~0.1 s alçak geçiren
    sim.ax += (dvx * fwd.x + dvy * fwd.y - sim.ax) * k;
    sim.ay += (dvx * left.x + dvy * left.y - sim.ay) * k;
    sim.prevV.copy(v);
  }
  const att = veh.attitude({ roll: 0, pitch: 0, yaw: 0 });
  sample[0] = Math.hypot(v.x, v.y) * 3.6;
  sample[1] = sim.ay / G;
  sample[2] = att.roll * RAD2DEG;
  sample[3] = att.pitch * RAD2DEG;
  for (let i = 0; i < 4; i++) {
    const c = veh.corners[i]!;
    sample[4 + i] = c.Fz;
    sample[8 + i] = c.inContact ? c.kappa : Number.NaN;
    sample[12 + i] = c.inContact ? c.alpha * RAD2DEG : Number.NaN;
  }
  sample[16] = sim.ax / G;
  sim.ring.push(world.time - sim.t0, sample);
  sim.qRing.push(world.time - sim.t0, veh.corners.map((c) => c.q * 1000));
}

// ---- Grafikler ----
const fmtT = (x: number): string => `${x.toFixed(1)} s`;
/** Küçük değerlerde daha çok ondalık: eksen işaretleri birbirinden ayırt edilsin. */
const fmtAuto = (y: number): string => (y === 0 ? '0' : Math.abs(y) < 0.1 ? y.toFixed(3) : Math.abs(y) < 10 ? y.toFixed(2) : y.toFixed(0));
function chart(id: string, title: string, yLabel: string, data: { t: number[]; ch: number[][] }, idx: number[], names: readonly string[], fmt: (y: number) => string, includeZero = false): void {
  const host = $(id);
  if (host.matches(':hover')) return; // imleç üzerindeyken yeniden çizme: araç ipucu okunabilsin
  const series: Series[] = idx.map((c, k) => ({ name: names[k]!, label: idx.length > 1 ? WHEELS[k] ?? names[k] : undefined, color: COLORS[k]!, xs: data.t, ys: data.ch[c]! }) as Series);
  renderLineChart(host, series, { title, xLabel: 'Zaman', yLabel, formatX: fmtT, formatY: fmt, height: 200, includeZero });
}

/**
 * Grafikler sırayla, kare başına en çok bir tane yeniden çizilir (altısı
 * birden ~15 ms sürer ve kare takılmasına yol açar).
 */
const chartJobs: Array<(d: { t: number[]; ch: number[][] }) => void> = [
  (d) => chart('chart-fz', 'Tekerlek yükleri Fz', 'kN', { t: d.t, ch: d.ch.map((c) => c.map((x) => x / 1000)) }, [4, 5, 6, 7], WHEEL_NAMES, (y) => y.toFixed(1), true),
  (d) => chart('chart-kappa', 'Boyuna kayma oranı κ', 'κ', d, [8, 9, 10, 11], WHEEL_NAMES, fmtAuto),
  (d) => chart('chart-alpha', 'Kayma açısı α', '°', d, [12, 13, 14, 15], WHEEL_NAMES, fmtAuto),
  () => chart('chart-q', 'Süspansiyon sıkışması q (+ sıkışma)', 'mm', sim.qRing.toArrays(), [0, 1, 2, 3], WHEEL_NAMES, (y) => y.toFixed(0)),
  (d) => {
    if ($('chart-attitude').matches(':hover')) return;
    renderLineChart($('chart-attitude'), [
      { name: 'Yuvarlanma (roll)', label: 'Roll', color: COLORS[0], xs: d.t, ys: d.ch[2]! },
      { name: 'Yunuslama (pitch, + burun aşağı)', label: 'Pitch', color: COLORS[1], xs: d.t, ys: d.ch[3]! },
    ], { title: 'Gövde açıları', xLabel: 'Zaman', yLabel: '°', formatX: fmtT, formatY: fmtAuto, height: 200 });
  },
  (d) => {
    if ($('chart-speed').matches(':hover')) return;
    renderLineChart($('chart-speed'), [
      { name: 'Yanal ivme a_y', label: 'a_y', color: COLORS[0], xs: d.t, ys: d.ch[1]! },
      { name: 'Boyuna ivme a_x', label: 'a_x', color: COLORS[1], xs: d.t, ys: d.ch[16]! },
    ], { title: 'Gövde ivmeleri', xLabel: 'Zaman', yLabel: 'g', formatX: fmtT, formatY: fmtAuto, height: 200, includeZero: true });
  },
];
let chartCursor = 0;
function renderNextChart(): void {
  const d = sim.ring.toArrays();
  if (d.t.length < 2) return;
  chartJobs[chartCursor]!(d);
  chartCursor = (chartCursor + 1) % chartJobs.length;
}

function tile(label: string, value: string, sub: string): string {
  const esc = (s: string): string => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
  return `<div class="tile"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div><div class="sub">${esc(sub)}</div></div>`;
}

function renderTiles(frameMs: number): void {
  const { veh, world } = sim;
  const d = veh.powertrain.drivetrain;
  const v = Math.hypot(veh.body.linearVelocity.x, veh.body.linearVelocity.y);
  const att = veh.attitude({ roll: 0, pitch: 0, yaw: 0 });
  const gear = d.gear === 0 ? 'N' : d.gear < 0 ? 'R' : String(d.gear);
  const stepUs = stepCountAcc > 0 ? (stepTimeAcc / stepCountAcc) * 1000 : 0;
  const iters = stepCountAcc > 0 ? iterAcc / stepCountAcc : 0;
  $('tiles').innerHTML = [
    tile('Hız', `${(v * 3.6).toFixed(1)} km/s`, `${v.toFixed(2)} m/s`),
    tile('Motor', `${(d.engineSpeed * 30 / Math.PI).toFixed(0)} rpm`, `vites ${gear} · gaz %${Math.round(veh.controls.throttle * 100)}`),
    tile('Yanal ivme', `${(sim.ay / G).toFixed(2)} g`, `boyuna ${(sim.ax / G).toFixed(2)} g`),
    tile('Gövde', `${(att.roll * RAD2DEG).toFixed(2)}°`, `roll · pitch ${(att.pitch * RAD2DEG).toFixed(2)}°`),
    tile('Direksiyon', `${(veh.controls.steering * RAD2DEG).toFixed(0)}°`, `tekerlek ${(veh.corners[0]!.steer * RAD2DEG).toFixed(1)}° / ${(veh.corners[1]!.steer * RAD2DEG).toFixed(1)}°`),
    tile('ΣFz / m·g', (veh.corners.reduce((s, c) => s + c.Fz, 0) / (veh.params.massProperties.mass * G)).toFixed(3), 'dinamik yük oranı'),
    tile('Fizik adımı', `${stepUs.toFixed(0)} µs`, `bütçe 4167 µs · ${world.dt * 1000 > 0 ? (1 / world.dt).toFixed(0) : '?'} Hz`),
    tile('Çözücü', `${iters.toFixed(1)} yineleme`, `en çok ${iterMax} · n = ${veh.dimension}`),
    tile('Simülasyon', `${(world.time - sim.t0).toFixed(1)} s`, `kare ${frameMs.toFixed(1)} ms`),
    ...(veh.engineThermal ? [tile('Motor ısısı', `su ${toCelsius(veh.engineThermal.coolantTemperature).toFixed(0)} °C`, `yağ ${toCelsius(veh.engineThermal.oilTemperature).toFixed(0)} °C · hasar %${(veh.engineThermal.damage * 100).toFixed(1)}`)] : []),
    tile('Lastik (sol ön)', `${toBar(veh.corners[0]!.tirePressure).toFixed(2)} bar`, `sırt ${toCelsius(veh.corners[0]!.tireTemperature).toFixed(0)} °C · karkas ${toCelsius(veh.corners[0]!.tireCarcassTemperature).toFixed(0)} °C`),
    tile('Elektronik', [veh.abs?.mode.some((m) => m !== 'off') ? 'ABS' : '', veh.tcs?.active ? 'TCS' : '', veh.esc?.active ? 'ESC' : '', veh.speedLimiter?.active ? 'sınır' : ''].filter(Boolean).join(' · ') || '—', 'devredeki sistemler'),
  ].join('');
  const st = $('status');
  if (world.halted) { st.className = 'status bad'; st.textContent = `Durduruldu: ${world.lastError?.message ?? ''}`; }
  else { st.className = 'status'; st.textContent = paused ? 'Duraklatıldı' : ''; }

  const rows = veh.corners.map((c, i) => `<tr><th>${WHEELS[i]}</th><td>${c.Fz.toFixed(0)}</td><td>${c.Fx.toFixed(0)}</td><td>${c.Fy.toFixed(0)}</td><td>${c.Mz.toFixed(1)}</td><td>${c.kappa.toFixed(3)}</td><td>${(c.alpha * RAD2DEG).toFixed(2)}</td><td>${(c.gamma * RAD2DEG).toFixed(2)}</td><td>${(c.q * 1000).toFixed(1)}</td><td>${(c.deflection * 1000).toFixed(1)}</td><td>${c.surface}</td></tr>`);
  $('corner-table').innerHTML = `<table><thead><tr><th></th><th>Fz N</th><th>Fx N</th><th>Fy N</th><th>Mz N·m</th><th>κ</th><th>α °</th><th>γ °</th><th>q mm</th><th>δ mm</th><th>zemin</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

// ---- Kamera ----
const camPos = new THREE.Vector3(), camTarget = new THREE.Vector3(), tmp = new THREE.Vector3();
const pv = new Vec3();
let camInit = false;
function updateCamera(frameSeconds: number): void {
  const b = sim.veh.body;
  const att = sim.veh.attitude({ roll: 0, pitch: 0, yaw: 0 });
  physicsToThreePosition(b.position, camTarget);
  const cy = Math.cos(att.yaw), sy = Math.sin(att.yaw);
  // Kamera konumu fizik çerçevesinde (yaw'a göre), sonra three'ye.
  const off = { chase: [-7, 0, 2.6], side: [0, -8, 1.5], front: [7, 0, 1.8], top: [0, 0.01, 22] }[cameraSel.value as 'chase'] ?? [-7, 0, 2.6];
  pv.set(b.position.x + cy * off[0]! - sy * off[1]!, b.position.y + sy * off[0]! + cy * off[1]!, b.position.z + off[2]!);
  physicsToThreePosition(pv, tmp);
  const k = camInit ? Math.min(frameSeconds / 0.25, 1) : 1;
  camPos.lerp(tmp, k);
  camInit = true;
  camera.position.copy(camPos);
  camera.lookAt(camTarget);
}

// ---- Döngü ----
reset();
let last = performance.now();
let frameAvg = 16.7;
let frame = 0;
renderer.setAnimationLoop((now) => {
  // rAF zaman damgası karenin başlangıcıdır; ilk karede performance.now() ölçümünden önce olabilir (negatif süre).
  const frameMs = Math.max(0, Math.min(now - last, 100));
  last = now;
  frameAvg += (frameMs - frameAvg) * 0.05;
  const simSeconds = paused ? 0 : (frameMs / 1000) * Number(speedSel.value);
  let alpha = sim.world.clock.alpha;
  let advanced = 0;
  if (!paused && !sim.world.halted) {
    const t0 = performance.now();
    const r = sim.world.advance(simSeconds);
    const t1 = performance.now();
    if (r.steps > 0) { stepTimeAcc += t1 - t0; stepCountAcc += r.steps; }
    alpha = r.alpha;
    advanced = r.steps * sim.world.dt;
  }
  sim.visual.sync(sim.world, sim.veh, alpha, advanced);
  updateCamera(frameMs / 1000);
  renderer.render(scene, camera);
  if (++frame % 6 === 0) renderTiles(frameAvg);
  if (frame % 3 === 0 && !paused) renderNextChart(); // her grafik ~0.3 s'de bir
});
