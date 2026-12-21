/**
 * Oyun istemcisi giriş noktası — Aşama 1: rijit cisim doğrulama sahnesi.
 *
 * Döngü:
 *   1. Gerçek kare süresi ölçülür (hız çarpanıyla ölçeklenir).
 *   2. World.advance sabit adımlarla fiziği ilerletir (görsel FPS'ten bağımsız).
 *   3. Görsel modeller önceki/şimdiki fizik durumu arasında interpolasyonla
 *      konumlanır.
 * Görsel katman hiçbir fiziksel sonuç üretmez; yalnızca okur.
 */
import * as THREE from 'three';
import { Vec3, type RotationIntegrator } from '@ccs/physics-core';
import { probeGpu } from './env-info.ts';
import { RigidBodyDemo } from './scenes/rigid-body-demo.ts';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

// ---- Ortam bilgisi ----
const gpu = probeGpu();
const envTable = $<HTMLTableElement>('envTable');
for (const [k, v] of [
  ['WebGL2', gpu.webgl2 ? 'destekleniyor' : 'DESTEKLENMİYOR'],
  ['GPU üreticisi', gpu.vendor],
  ['GPU / sürücü', gpu.renderer],
  ['Maks. doku', String(gpu.maxTextureSize)],
  ['Tarayıcı', navigator.userAgent],
  ['Mantıksal çekirdek', String(navigator.hardwareConcurrency ?? '?')],
] as const) {
  const tr = envTable.insertRow();
  tr.insertCell().textContent = k;
  tr.insertCell().textContent = v;
}

if (!gpu.webgl2) {
  $('bodies').innerHTML = '<tr><td class="bad" colspan="5">Bu tarayıcıda WebGL2 yok; sahne çizilemiyor.</td></tr>';
  throw new Error('WebGL2 desteklenmiyor');
}

// ---- Three.js sahnesi ----
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
$('viewport').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x101214);
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(0, 3.2, 9.5);
camera.lookAt(0, 0, 0);
scene.add(new THREE.HemisphereLight(0xffffff, 0x303030, 1.3));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(4, 8, 6);
scene.add(sun);
const grid = new THREE.GridHelper(20, 20, 0x3a4048, 0x23272c);
grid.position.y = -1.6;
scene.add(grid);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---- Demo durumu ----
const integratorSel = $<HTMLSelectElement>('integrator');
const frequencySel = $<HTMLSelectElement>('frequency');
const speedSel = $<HTMLSelectElement>('speed');
const pauseBtn = $<HTMLButtonElement>('pause');

let demo = createDemo();
let paused = false;

function createDemo(): RigidBodyDemo {
  const d = new RigidBodyDemo({
    frequency: Number(frequencySel.value),
    integrator: integratorSel.value as RotationIntegrator,
  });
  scene.add(d.group);
  d.syncVisuals(0);
  return d;
}

function resetDemo(): void {
  scene.remove(demo.group);
  demo.dispose();
  demo = createDemo();
  stepTimeAcc = 0;
  stepCountAcc = 0;
}

$('reset').addEventListener('click', resetDemo);
integratorSel.addEventListener('change', resetDemo);
frequencySel.addEventListener('change', resetDemo);
pauseBtn.addEventListener('click', () => {
  paused = !paused;
  pauseBtn.textContent = paused ? 'Devam' : 'Duraklat';
});

// ---- Telemetri tablosu ----
const bodiesTbody = $<HTMLTableSectionElement>('bodies');
const statsTbody = $<HTMLTableSectionElement>('stats');
const AXIS_COLORS = ['#e5534b', '#57ab5a', '#539bf5'];

function fmtSci(x: number): string {
  if (x === 0) return '0';
  return x.toExponential(2);
}

const wBody = new Vec3();
const axisWorld = new Vec3();
function renderTables(frameMs: number): void {
  const rows = demo.bodies.map((d, i) => {
    d.body.vectorToBody(d.body.angularVelocity, wBody);
    const e = new Vec3(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0);
    d.body.vectorToWorld(e, axisWorld);
    const align = axisWorld.dot(e);
    const dE = d.body.rotationalKineticEnergy() / d.E0 - 1;
    const dL = d.body.angularMomentum.length() / d.L0 - 1;
    const alignCls = align < 0 ? 'warn' : '';
    const eCls = Math.abs(dE) > 1e-3 ? 'bad' : 'ok';
    return `<tr>
      <td><span class="sw" style="background:${AXIS_COLORS[i]}"></span>${d.label}</td>
      <td>${wBody.x.toFixed(2)}, ${wBody.y.toFixed(2)}, ${wBody.z.toFixed(2)}</td>
      <td class="${alignCls}">${align >= 0 ? '+' : ''}${align.toFixed(3)}</td>
      <td class="${eCls}">${fmtSci(dE)}</td>
      <td>${fmtSci(dL)}</td>
    </tr>`;
  });
  bodiesTbody.innerHTML = rows.join('');

  const w = demo.world;
  const status = w.halted
    ? `<span class="bad">Durduruldu: ${w.lastError?.message ?? ''}</span>`
    : paused
      ? '<span class="warn">Duraklatıldı</span>'
      : '<span class="ok">Çalışıyor</span>';
  const stepUs = stepCountAcc > 0 ? (stepTimeAcc / stepCountAcc) * 1000 : 0;
  const stats: Array<[string, string]> = [
    ['Durum', status],
    ['Simüle edilen süre', `${w.time.toFixed(2)} s (${w.stepCount} adım, dt = ${(w.dt * 1000).toFixed(3)} ms)`],
    ['Fizik adımı (ort.)', `${stepUs.toFixed(2)} µs — 3 cisim, ${w.rotationIntegrator}`],
    ['Atılan süre', w.clock.droppedTime > 0 ? `<span class="warn">${w.clock.droppedTime.toFixed(3)} s</span>` : '0 s'],
    ['Görsel kare', `${frameMs.toFixed(2)} ms (${(1000 / frameMs).toFixed(0)} FPS)`],
  ];
  statsTbody.innerHTML = stats.map(([k, v]) => `<tr><td style="color:#9aa3ad;width:150px">${k}</td><td>${v}</td></tr>`).join('');
}

// ---- Döngü ----
let last = performance.now();
let frameAvg = 16.7;
let stepTimeAcc = 0;
let stepCountAcc = 0;
let frameCounter = 0;

renderer.setAnimationLoop((now) => {
  // rAF zaman damgası karenin başlangıcıdır; ilk karede performance.now() ölçümünden önce olabilir (negatif süre).
  const frameMs = Math.max(0, Math.min(now - last, 250)); // sekme arka planda kaldıysa büyük sıçramayı sınırla
  last = now;
  frameAvg += (frameMs - frameAvg) * 0.05;

  let alpha = demo.world.clock.alpha;
  if (!paused && !demo.world.halted) {
    const t0 = performance.now();
    const r = demo.world.advance((frameMs / 1000) * Number(speedSel.value));
    const t1 = performance.now();
    if (r.steps > 0) {
      stepTimeAcc += t1 - t0;
      stepCountAcc += r.steps;
    }
    alpha = r.alpha;
  }
  demo.syncVisuals(alpha);
  renderer.render(scene, camera);

  if (++frameCounter % 6 === 0) renderTables(frameAvg);
});
