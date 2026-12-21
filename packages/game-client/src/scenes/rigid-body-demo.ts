/**
 * Aşama 1 doğrulama sahnesi: kuvvetsiz ortamda dönen üç kutu.
 *
 * Fizik tamamen @ccs/physics-core içinde hesaplanır; bu dosya yalnızca
 * dünyayı kurar, fizik çıktısını okur ve çizer. Görsel taraf hiçbir hareket
 * üretmez (MASTER_PROMPT §13).
 *
 * Kutu: 2.0 × 1.0 × 0.4 m, 50 kg → Ixx < Iyy < Izz (küçük, ara, büyük eksen).
 * Her kutu bir asal eksen etrafında 4 rad/s ile döndürülür ve diğer eksenlere
 * küçük bir bozulma eklenir. Beklenen: x ve z dönüşleri kararlı, y dönüşü
 * kararsız (Dzhanibekov etkisi). Bu sonuç physics-core testlerinde de
 * doğrulanmıştır; burada görsel olarak izlenir.
 */
import * as THREE from 'three';
import {
  Quat,
  RigidBody,
  Vec3,
  World,
  composeMassProperties,
  solidBoxInertia,
  type RotationIntegrator,
} from '@ccs/physics-core';
import { physicsToThreePosition, physicsToThreeQuaternion } from '../rendering/coords.ts';

export const BOX = { lx: 2.0, ly: 1.0, lz: 0.4, mass: 50 } as const;
export const SPIN_RATE = 4; // rad/s
export const PERTURBATION = 0.02; // rad/s

export interface DemoBody {
  readonly label: string;
  readonly axisName: string;
  readonly body: RigidBody;
  readonly mesh: THREE.Group;
  readonly E0: number;
  readonly L0: number;
}

export interface DemoOptions {
  readonly frequency: number;
  readonly integrator: RotationIntegrator;
}

const AXES: ReadonlyArray<{ label: string; axisName: string; axis: 0 | 1 | 2; color: number }> = [
  { label: 'Küçük eksen (x)', axisName: 'x', axis: 0, color: 0xe5534b },
  { label: 'Ara eksen (y)', axisName: 'y', axis: 1, color: 0x57ab5a },
  { label: 'Büyük eksen (z)', axisName: 'z', axis: 2, color: 0x539bf5 },
];

function makeBoxMesh(spinColor: number): THREE.Group {
  const g = new THREE.Group();
  // Görsel geometri fizik çerçevesinde tanımlanır: x ileri, y sola, z yukarı.
  // Three eşlemesi: (x, z, −y) → kutu boyutları (lx, lz, ly).
  const geom = new THREE.BoxGeometry(BOX.lx, BOX.lz, BOX.ly);
  const mat = new THREE.MeshStandardMaterial({ color: 0x8a939e, metalness: 0.1, roughness: 0.6 });
  g.add(new THREE.Mesh(geom, mat));
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geom), new THREE.LineBasicMaterial({ color: 0x2a2f35 }));
  g.add(edges);
  // Gövdeye bağlı eksen okları (fizik x=kırmızı, y=yeşil, z=mavi), Three eksenlerinde.
  const arrow = (dir: THREE.Vector3, color: number, len: number): THREE.ArrowHelper =>
    new THREE.ArrowHelper(dir, new THREE.Vector3(), len, color, 0.18, 0.1);
  g.add(arrow(new THREE.Vector3(1, 0, 0), 0xe5534b, 1.4));
  g.add(arrow(new THREE.Vector3(0, 0, -1), 0x57ab5a, 0.9));
  g.add(arrow(new THREE.Vector3(0, 1, 0), 0x539bf5, 0.7));
  // Dönüş eksenini vurgulayan halka.
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.15, 0.03, 8, 24),
    new THREE.MeshBasicMaterial({ color: spinColor }),
  );
  ring.position.set(0, BOX.lz / 2 + 0.05, 0);
  g.add(ring);
  return g;
}

export class RigidBodyDemo {
  readonly world: World;
  readonly bodies: DemoBody[] = [];
  readonly group = new THREE.Group();
  private readonly tmpPos = new Vec3();
  private readonly tmpQuat = new Quat();

  constructor(opts: DemoOptions) {
    this.world = new World({
      frequency: opts.frequency,
      gravity: new Vec3(0, 0, 0),
      rotationIntegrator: opts.integrator,
      invariantPolicy: 'halt',
      // 16× hız, 960 Hz ve 60 FPS'te kare başına 256 adım gerekir.
      maxStepsPerFrame: 512,
    });

    const props = composeMassProperties([
      {
        name: 'box',
        mass: BOX.mass,
        centerOfMass: new Vec3(0, 0, 0),
        inertia: solidBoxInertia(BOX.mass, BOX.lx, BOX.ly, BOX.lz),
      },
    ]);

    AXES.forEach((a, i) => {
      const body = new RigidBody(a.label, props);
      body.position.set((i - 1) * 3.2, 0, 0);
      const w = [PERTURBATION, PERTURBATION, PERTURBATION];
      w[a.axis] = SPIN_RATE;
      body.setAngularVelocity(new Vec3(w[0], w[1], w[2]));
      this.world.addBody(body);
      const mesh = makeBoxMesh(a.color);
      this.group.add(mesh);
      this.bodies.push({
        label: a.label,
        axisName: a.axisName,
        body,
        mesh,
        E0: body.rotationalKineticEnergy(),
        L0: body.angularMomentum.length(),
      });
    });
  }

  /** Fizik sonucunu interpolasyonla görsel modellere aktarır. */
  syncVisuals(alpha: number): void {
    for (const d of this.bodies) {
      this.world.interpolatedReferencePose(d.body, alpha, this.tmpPos, this.tmpQuat);
      physicsToThreePosition(this.tmpPos, d.mesh.position);
      physicsToThreeQuaternion(this.tmpQuat, d.mesh.quaternion);
    }
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Line) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
}
