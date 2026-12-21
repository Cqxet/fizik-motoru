/**
 * Aşama 0 ortam kontrol sayfası.
 *
 * Amaç: oyun değil. Şunları doğrular:
 *  - Vite + TypeScript derleme zinciri tarayıcıda çalışıyor.
 *  - WebGL2 bağlamı açılabiliyor; GPU üreticisi/sürücüsü raporlanıyor
 *    (AMD / NVIDIA / Intel uyumluluk matrisi için).
 *  - Çalışma alanı paketleri (@ccs/physics-core, @ccs/units) tarayıcı
 *    paketine sorunsuz dahil edilebiliyor.
 *  - Render döngüsünün kare süresi ölçülebiliyor.
 *
 * Sahnedeki küp yalnızca render döngüsünün çalıştığını gösterir; herhangi bir
 * fiziksel hareketi temsil etmez.
 */
import * as THREE from 'three';
import { assertFinite } from '@ccs/physics-core';
import { fromKmh } from '@ccs/units';

interface GpuInfo {
  webgl2: boolean;
  vendor: string;
  renderer: string;
  maxTextureSize: number;
}

function probeGpu(): GpuInfo {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (!gl) return { webgl2: false, vendor: '-', renderer: '-', maxTextureSize: 0 };
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const vendor = dbg ? String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL)) : String(gl.getParameter(gl.VENDOR));
  const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
  const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return { webgl2: true, vendor, renderer, maxTextureSize };
}

const table = document.getElementById('info') as HTMLTableElement;
function row(label: string, value: string, cls?: 'ok' | 'bad'): HTMLTableCellElement {
  const tr = table.insertRow();
  tr.insertCell().textContent = label;
  const td = tr.insertCell();
  td.textContent = value;
  if (cls) td.className = cls;
  return td;
}

const gpu = probeGpu();
row('WebGL2', gpu.webgl2 ? 'destekleniyor' : 'DESTEKLENMİYOR', gpu.webgl2 ? 'ok' : 'bad');
row('GPU üreticisi', gpu.vendor);
row('GPU / sürücü', gpu.renderer);
row('Maks. doku', String(gpu.maxTextureSize));
row('Tarayıcı', navigator.userAgent);
row('Mantıksal çekirdek', String(navigator.hardwareConcurrency ?? '?'));
row('Cross-origin isolated', String(globalThis.crossOriginIsolated === true));

// Paket zinciri: değer anlamlı değil, içe aktarmanın çalıştığını gösterir.
row('Paket bağlantısı', `100 km/h = ${assertFinite('v', fromKmh(100)).toFixed(4)} m/s`, 'ok');
const frameCell = row('Kare süresi', 'ölçülüyor…');

if (gpu.webgl2) {
  const host = document.getElementById('viewport') as HTMLDivElement;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101214);
  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 500);
  camera.position.set(6, 4, 8);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.GridHelper(20, 20, 0x3a4048, 0x23272c));
  scene.add(new THREE.AxesHelper(2));
  scene.add(new THREE.HemisphereLight(0xffffff, 0x303030, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(5, 10, 3);
  scene.add(sun);

  const cube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x4f8cc9 }));
  cube.position.y = 0.5;
  scene.add(cube);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Kare süresi: son 120 karenin ortalaması ve en kötüsü.
  const samples: number[] = [];
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = now - last;
    last = now;
    samples.push(dt);
    if (samples.length > 120) samples.shift();
    if (samples.length === 120) {
      const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
      const worst = Math.max(...samples);
      frameCell.textContent = `ort. ${avg.toFixed(2)} ms (${(1000 / avg).toFixed(0)} FPS), en kötü ${worst.toFixed(2)} ms`;
    }
    cube.rotation.y += dt * 0.0005;
    renderer.render(scene, camera);
  });
}
