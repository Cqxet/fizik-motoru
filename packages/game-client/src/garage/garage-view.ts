/**
 * Garajın canlı 3B görünümü (Aşama 10).
 *
 * Model: tools/car-model/generate_coupe.py'nin ürettiği genel coupe
 * (public/models/generic-coupe.glb). Düğüm adları o betikle sözleşmedir.
 * GLB, fizik referans çerçevesinde üretilir ve glTF'nin +Y yukarı dönüşümü
 * ADR-008 eşlemesiyle aynıdır; bu yüzden gövde düğümleri olduğu gibi gövde
 * grubuna girer ve grup fizik duruşuyla (coords.ts) yerleştirilir.
 *
 * Bu dosya hiçbir şey HESAPLAMAZ: duruş static-pose.ts'den (fizik), parça
 * görünürlüğü ve ölçüler visual-state.ts'den gelir. Burada yalnızca çizilir.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { toMm } from '@ccs/units';
import { physicsToThreePosition, physicsToThreeQuaternion } from '../rendering/coords.ts';
import { CarRig, loadCarModel } from '../scenes/car-rig.ts';
import type { StaticPose } from './static-pose.ts';
import type { VisualState } from './visual-state.ts';

/** Yük çubuğu ölçeği: 1 m = 10 kN. */
const LOAD_SCALE = 1 / 10000;

export interface ViewLabels {
  /** [FL, FR, RL, RR] yük etiketleri ve kütle merkezi etiketi için HTML öğeleri (sayfa sağlar). */
  readonly loads: readonly [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
  readonly com: HTMLElement;
}

export type CameraPreset = 'threeQuarter' | 'side' | 'front' | 'rear' | 'top';

export class GarageView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);
  readonly controls: OrbitControls;
  private rig: CarRig | null = null;
  private readonly bars: THREE.Mesh[] = [];
  private readonly ghost = new THREE.Group();
  private readonly comMarker: THREE.Mesh;
  private readonly comLine: THREE.Line;
  private ready = false;
  private pending: { visual: VisualState; pose: StaticPose; previous: StaticPose | null } | null = null;
  private lastPose: StaticPose | null = null;
  private last: { visual: VisualState; pose: StaticPose; previous: StaticPose | null } | null = null;
  private readonly tmp = new THREE.Vector3();
  private readonly host: HTMLElement;
  private readonly labels: ViewLabels;
  showGhost = true;
  showLoads = true;

  constructor(host: HTMLElement, labels: ViewLabels) {
    this.host = host;
    this.labels = labels;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    host.prepend(this.renderer.domElement);

    this.scene.add(new THREE.HemisphereLight(0xdfe6ee, 0x30343a, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(5, 8, 4);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xbcd2ff, 0.8);
    rim.position.set(-6, 3, -5);
    this.scene.add(rim);

    const floor = new THREE.Mesh(new THREE.CircleGeometry(7, 64), new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.001;
    this.scene.add(floor);
    const grid = new THREE.GridHelper(12, 24, 0x4a515a, 0x383d44);
    grid.position.y = 0.0005;
    this.scene.add(grid);

    this.scene.add(this.ghost);
    this.comMarker = new THREE.Mesh(new THREE.SphereGeometry(0.045, 20, 12), new THREE.MeshBasicMaterial({ color: 0xf2c230, depthTest: false }));
    this.comMarker.renderOrder = 10;
    this.comLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineDashedMaterial({ color: 0xf2c230, dashSize: 0.04, gapSize: 0.03, depthTest: false }));
    this.comLine.renderOrder = 10;
    this.scene.add(this.comLine);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = false;
    this.controls.minDistance = 2;
    this.controls.maxDistance = 14;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.controls.addEventListener('change', () => this.render());
    this.setCamera('threeQuarter');

    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
  }

  /** Modeli yükler; eksik düğüm varsa hata verir (sözleşme). */
  async load(url: string): Promise<void> {
    const rig = new CarRig(await loadCarModel(url));
    this.rig = rig;
    this.scene.add(rig.group);
    rig.group.add(this.comMarker);

    // Önceki duruşun hayaleti: gövde kabuğu, saydam, kenar çizgili.
    const ghostMat = new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.18, depthWrite: false });
    const shell = rig.shell.clone();
    shell.traverse((o) => { if (o instanceof THREE.Mesh) o.material = ghostMat; });
    const edges = new THREE.Group();
    shell.traverse((o) => {
      if (o instanceof THREE.Mesh) edges.add(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 35), new THREE.LineBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.55 })));
    });
    this.ghost.add(shell, edges);
    this.ghost.visible = false;

    for (let i = 0; i < 4; i++) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 12), new THREE.MeshBasicMaterial({ color: 0xd9dde2, transparent: true, opacity: 0.85 }));
      this.scene.add(bar);
      this.bars.push(bar);
    }
    this.ready = true;
    if (this.pending) { const p = this.pending; this.pending = null; this.update(p.visual, p.pose, p.previous); }
  }

  /** Görünümü kurulumun durumuna ve fizik duruşuna getirir; `previous`: önceki duruş (hayalet). */
  update(visual: VisualState, pose: StaticPose, previous: StaticPose | null): void {
    if (!this.ready) { this.pending = { visual, pose, previous }; return; }
    this.last = { visual, pose, previous };
    this.lastPose = pose;
    const rig = this.rig!;
    place(rig.group, pose);
    this.ghost.visible = this.showGhost && previous !== null && poseDiffers(previous, pose);
    if (previous) place(this.ghost, previous);
    rig.applyVisual(visual);
    pose.corners.forEach((cp, i) => rig.setWheel(i, cp.hub, cp.axleOut, 0));

    // Kütle merkezi (gövde çerçevesi) ve zemine dikey çizgi.
    physicsToThreePosition(pose.centerOfMass, this.comMarker.position);
    this.comMarker.updateMatrixWorld(true);
    const w = this.comMarker.getWorldPosition(this.tmp);
    const pts = this.comLine.geometry.attributes['position'] as THREE.BufferAttribute;
    pts.setXYZ(0, w.x, w.y, w.z);
    pts.setXYZ(1, w.x, 0, w.z);
    pts.needsUpdate = true;
    this.comLine.computeLineDistances();

    // Yük çubukları: temas noktasının dışında, yükle orantılı yükseklik (1 m = 10 kN).
    rig.group.updateMatrixWorld(true);
    this.bars.forEach((bar, i) => {
      const h = Math.max(pose.corners[i]!.load * LOAD_SCALE, 0.01);
      const p = rig.wheelWorldPosition(i, this.tmp);
      const side = i % 2 === 0 ? 1 : -1;
      bar.visible = this.showLoads;
      bar.scale.set(1, h, 1);
      bar.position.set(p.x, h / 2, p.z - side * (rig.tireWidth(i) / 2 + 0.12));
    });
    this.render();
  }

  /** Gövde kabuğunu saydam yapar: kafes, koltuklar ve kütle merkezi görünür. */
  setXray(on: boolean): void {
    this.rig?.setXray(on);
    this.render();
  }

  /** Son durumu yeniden çizer (seçenek değişince). */
  redraw(): void {
    if (this.last) this.update(this.last.visual, this.last.pose, this.last.previous);
  }

  setCamera(preset: CameraPreset): void {
    const target = new THREE.Vector3(1.3, 0.5, 0);
    const pos: Record<CameraPreset, [number, number, number]> = {
      threeQuarter: [6.4, 2.4, -4.6], side: [1.3, 1.0, -7.6], front: [8.2, 1.1, 0], rear: [-5.6, 1.4, 0], top: [1.3, 8.5, 0.01],
    };
    this.camera.position.set(...pos[preset]);
    this.controls.target.copy(target);
    this.controls.update();
    this.render();
  }

  private resize(): void {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (w === 0 || h === 0) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.render();
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
    this.placeLabels();
  }

  /** HTML etiketleri ekran konumuna taşır (yük çubuklarının tepesi, kütle merkezi). */
  private placeLabels(): void {
    const pose = this.lastPose;
    const w = this.host.clientWidth, h = this.host.clientHeight;
    const put = (el: HTMLElement, p: THREE.Vector3, visible: boolean): void => {
      p.project(this.camera);
      el.hidden = !visible || p.z > 1;
      el.style.left = `${((p.x + 1) / 2) * w}px`;
      el.style.top = `${((1 - p.y) / 2) * h}px`;
    };
    this.labels.loads.forEach((el, i) => {
      const bar = this.bars[i];
      if (!pose || !bar) { el.hidden = true; return; }
      el.textContent = `${(pose.corners[i]!.load / 1000).toFixed(2)} kN`;
      put(el, this.tmp.copy(bar.position).setY(bar.scale.y + 0.06), this.showLoads);
    });
    if (pose) {
      this.labels.com.textContent = `KM ${toMm(pose.centerOfMassHeight).toFixed(0)} mm`;
      put(this.labels.com, this.comMarker.getWorldPosition(this.tmp), true);
    } else this.labels.com.hidden = true;
  }
}

function place(g: THREE.Object3D, pose: StaticPose): void {
  physicsToThreePosition(pose.position, g.position);
  physicsToThreeQuaternion(pose.orientation, g.quaternion);
}

/** Hayaleti yalnızca görünür bir fark varsa göster (0.5 mm / 0.02°). */
function poseDiffers(a: StaticPose, b: StaticPose): boolean {
  return Math.abs(a.position.z - b.position.z) > 5e-4 || Math.abs(a.pitch - b.pitch) > 3.5e-4 || Math.abs(a.roll - b.roll) > 3.5e-4;
}
