/**
 * Aşama 3 araç görseli: gövde, dört tekerlek, lastik kuvveti okları ve
 * zemin örgüsü. Yalnızca fizik durumunu OKUR (MASTER_PROMPT §13).
 *
 * Gövde, World'ün iki adım arası interpolasyonuyla konumlanır. Tekerlekler
 * gövde grubunun çocuklarıdır: yerel pozları (referans çerçevesinde göbek
 * konumu ve eksen yönü) güncel fizik durumundan hesaplanır, böylece gövdeyle
 * birlikte aynı interpolasyonu alırlar.
 */
import * as THREE from 'three';
import { Quat, SURFACES, Vec3, createGroundSample, travelAxis, type Ground, type Vehicle, type World } from '@ccs/physics-core';
import { physicsToThreePosition, physicsToThreeQuaternion } from '../rendering/coords.ts';
import type { TerrainExtent } from './vehicle-scenarios.ts';
import { CarRig, type CarModelAsset } from './car-rig.ts';
import type { VisualState } from '../garage/visual-state.ts';

const TIRE_WIDTH = 0.225;
/** Ok ölçeği: 1 m = 4 kN. */
const FORCE_SCALE = 1 / 4000;

function gridTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#24282d';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#3a4048';
  g.lineWidth = 2;
  g.strokeRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** Zemini (fizik Ground'u) örnekleyen örgü: görsel yüzey, fiziğin kullandığı yüzeyle aynı. */
export function buildTerrain(ground: Ground, e: TerrainExtent, color: number): THREE.Mesh {
  const nx = Math.max(2, Math.round((e.x1 - e.x0) / e.spacing) + 1);
  const ny = Math.max(2, Math.round((e.y1 - e.y0) / e.spacing) + 1);
  const pos = new Float32Array(nx * ny * 3);
  const uv = new Float32Array(nx * ny * 2);
  const s = createGroundSample(SURFACES.dryAsphalt);
  const tmp = new Vec3();
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const x = e.x0 + ((e.x1 - e.x0) * i) / (nx - 1);
      const y = e.y0 + ((e.y1 - e.y0) * j) / (ny - 1);
      ground.sample(x, y, s);
      physicsToThreePosition(tmp.set(x, y, s.height), tmp);
      const k = j * nx + i;
      pos.set([tmp.x, tmp.y, tmp.z], k * 3);
      uv.set([x, y], k * 2); // 1 m'lik kareler
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      // Three'de y yukarı: fizik (x, y) düzlemi → three (x, −z); sarım yukarı bakacak şekilde.
      idx.push(a, b, c, b, d, c);
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geom.setIndex(idx);
  geom.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color, map: gridTexture(), roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  return new THREE.Mesh(geom, mat);
}

function wheelMesh(radius: number): THREE.Group {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, TIRE_WIDTH, 28),
    new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.9 }),
  );
  g.add(tire);
  // Dönüşü görünür kılan jant kolları (silindir ekseni = yerel y).
  const spokeMat = new THREE.MeshStandardMaterial({ color: 0xb8bec6, metalness: 0.6, roughness: 0.35 });
  for (let k = 0; k < 3; k++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.5, TIRE_WIDTH + 0.01, 0.05), spokeMat);
    spoke.rotation.y = (k * Math.PI) / 3;
    g.add(spoke);
  }
  return g;
}

function bodyMesh(): THREE.Group {
  const g = new THREE.Group();
  // Fizik referans çerçevesinde (x ileri, y sol, z yukarı) tanımlanır; three
  // eşlemesi (x, z, −y) → kutu boyutları (lx, lz, ly), merkez (cx, cz, −cy).
  const box = (lx: number, ly: number, lz: number, cx: number, cz: number, color: number, opacity = 1): THREE.Mesh => {
    const geom = new THREE.BoxGeometry(lx, lz, ly);
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15, transparent: opacity < 1, opacity });
    const m = new THREE.Mesh(geom, mat);
    m.position.set(cx, cz, 0);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geom), new THREE.LineBasicMaterial({ color: 0x15181b }));
    m.add(edges);
    return m;
  };
  // Gövde iz genişliğinden dar çizilir: tekerlek ve süspansiyon hareketi görünsün.
  g.add(box(4.4, 1.22, 0.5, 1.35, 0.48, 0x6d7782));
  g.add(box(2.0, 1.12, 0.55, 1.2, 1.0, 0x8a939e, 0.9));
  g.add(box(0.06, 1.0, 0.4, 2.22, 0.98, 0x338ced)); // ön cam: yön işareti
  return g;
}

/**
 * Araç görseli. Model verilirse (Aşama 10) betikle üretilen gövde ve
 * tekerlekler (CarRig) kullanılır; verilmezse Aşama 3'ün kutu gövdesi ve
 * silindir tekerlekleri. İki durumda da poz yalnızca fizik durumundan okunur.
 */
export class VehicleVisual {
  readonly group = new THREE.Group();
  readonly body: THREE.Group;
  private readonly rig: CarRig | null;
  private readonly wheels: THREE.Group[] = [];
  private readonly spin = [0, 0, 0, 0];
  private readonly forceArrows: THREE.ArrowHelper[] = [];
  private readonly loadArrows: THREE.ArrowHelper[] = [];
  private readonly pos = new Vec3();
  private readonly quat = new Quat();
  private readonly v = new Vec3();
  private readonly hub = new Vec3();
  private readonly s = new Vec3();
  private readonly tv = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly qa = new THREE.Quaternion();
  private readonly qs = new THREE.Quaternion();

  constructor(veh: Vehicle, model: { asset: CarModelAsset; visual: VisualState } | null = null) {
    this.rig = model ? new CarRig(model.asset) : null;
    if (this.rig) this.rig.applyVisual(model!.visual);
    this.body = this.rig ? this.rig.group : bodyMesh();
    this.group.add(this.body);
    veh.params.tires.forEach((t) => {
      if (!this.rig) {
        const w = wheelMesh(t.mf.UNLOADED_RADIUS);
        this.wheels.push(w);
        this.body.add(w);
      }
      const fa = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.1, 0xe76624, 0.12, 0.07);
      const la = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 0.1, 0xd9dde2, 0.12, 0.07);
      this.forceArrows.push(fa);
      this.loadArrows.push(la);
      this.group.add(fa, la);
    });
  }

  /** Lastik kuvveti oklarını göster (turuncu: yatay kuvvet, açık gri: dikey yük). */
  showForces = true;

  /**
   * @param simDt bu karede ilerleyen simülasyon süresi (tekerlek dönüş açısı için).
   */
  sync(world: World, veh: Vehicle, alpha: number, simDt: number): void {
    world.interpolatedReferencePose(veh.body, alpha, this.pos, this.quat);
    physicsToThreePosition(this.pos, this.body.position);
    physicsToThreeQuaternion(this.quat, this.body.quaternion);

    veh.updateCornerPoses();
    const b = veh.body;
    const wheelSpeeds = veh.powertrain.drivetrain.wheelSpeeds;
    veh.params.corners.forEach((c, i) => {
      const cs = veh.corners[i]!;
      this.spin[i] = (this.spin[i]! + wheelSpeeds[i]! * simDt) % (2 * Math.PI);
      // Yerel konum: h₀ + q·s (referans çerçevesi)
      travelAxis(c.geometry, this.s);
      this.hub.copy(c.geometry.hubPosition).addScaled(this.s, cs.q);
      // Yerel eksen: gövdeye göre tekerlek ekseni (direksiyon, kamber, toe dahil).
      b.vectorToBody(cs.axle, this.v);
      if (this.rig) {
        const side = Math.sign(c.geometry.hubPosition.y) || 1;
        if (this.v.y * side < 0) this.v.scale(-1);
        this.rig.setWheel(i, this.hub, this.v, this.spin[i]!);
      } else {
        const w = this.wheels[i]!;
        physicsToThreePosition(this.hub, w.position);
        // Silindirin y ekseni tekerlek eksenine hizalanır.
        physicsToThreePosition(this.v, this.tv);
        this.qa.setFromUnitVectors(this.up, this.tv.normalize());
        this.qs.setFromAxisAngle(this.up, this.spin[i]!);
        w.quaternion.copy(this.qa).multiply(this.qs);
      }

      // Kuvvet okları (dünya, temas noktasında; son adımın değerleri).
      const fa = this.forceArrows[i]!, la = this.loadArrows[i]!;
      fa.visible = la.visible = this.showForces && cs.inContact;
      if (!fa.visible) return;
      physicsToThreePosition(cs.contactPoint, this.tv);
      fa.position.copy(this.tv);
      la.position.copy(this.tv);
      // t_x = a × n, t_y = n × t_x (düz kabul: n ≈ z)
      const ax = cs.axle;
      let tx = ax.y, ty = -ax.x;
      const l = Math.hypot(tx, ty) || 1;
      tx /= l; ty /= l;
      const fx = cs.Fx * tx - cs.Fy * ty, fy = cs.Fx * ty + cs.Fy * tx;
      const fh = Math.hypot(fx, fy);
      if (fh > 20) {
        fa.setDirection(this.tv.set(fx, 0, -fy).normalize());
        fa.setLength(Math.max(fh * FORCE_SCALE, 0.13), 0.12, 0.07);
      } else fa.setLength(0.001, 0.0005, 0.0005);
      la.setDirection(this.up);
      la.setLength(Math.max(cs.Fz * FORCE_SCALE, 0.13), 0.12, 0.07);
    });
  }

  /** Saydam gövde (yalnızca modelle). */
  setXray(on: boolean): void {
    this.rig?.setXray(on, 0.3);
  }

  dispose(): void {
    if (this.rig) {
      // Model geometrileri önbellekte paylaşılır; yalnızca düzeneğin kendi malzemeleri ve oklar bırakılır.
      this.rig.dispose();
      for (const a of [...this.forceArrows, ...this.loadArrows]) a.dispose();
      return;
    }
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Line) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
}
