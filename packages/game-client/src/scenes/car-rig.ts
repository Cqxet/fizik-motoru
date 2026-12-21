/**
 * Betikle üretilen araç modelinin (public/models/generic-coupe.glb) sahneye
 * kurulumu: gövde grubu, parçaya bağlı düğümler ve dört tekerlek.
 *
 * Garaj görünümü (statik duruş) ve sürüş sahnesi (vehicle.html, canlı fizik)
 * aynı düzeneği kullanır. Düzenek hiçbir şey hesaplamaz: gövde grubunun
 * pozu ve tekerleklerin göbek konumu, ekseni ve dönüş açısı çağırandan
 * (fizik durumundan) gelir.
 *
 * Model fizik referans çerçevesinde üretilir ve glTF'nin +Y yukarı dönüşümü
 * ADR-008 eşlemesiyle aynıdır; gövde düğümleri dönüşümsüz gövde grubuna girer.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CompoundId } from '@ccs/vehicle-data';
import { physicsToThreePosition, type XYZ } from '../rendering/coords.ts';
import { BODY_NODES, PART_NODES, REQUIRED_NODES, UNIT_RIM_RADIUS } from '../garage/model-contract.ts';
import type { VisualState } from '../garage/visual-state.ts';

/** Hamur işareti: lastik yanağındaki renkli halka (seri lastikte yok). Lejant sayfalarda. */
export const COMPOUND_COLORS: Record<CompoundId, number> = {
  street: 0xd9dde2, sport: 0xf2c230, semiSlick: 0xdc3c3d, slick: 0xb34bd6, drift: 0x3fae6a, rally: 0x338ced,
};

export interface CarModelAsset {
  readonly nodes: ReadonlyMap<string, THREE.Object3D>;
}

const cache = new Map<string, Promise<CarModelAsset>>();

/** glTF sahnesinden varlık: sözleşmedeki düğümler eksikse hata (Node testleri de bunu kullanır). */
export function assetFromScene(root: THREE.Object3D): CarModelAsset {
  const nodes = new Map<string, THREE.Object3D>();
  root.traverse((o) => { if (o.name) nodes.set(o.name, o); });
  const missing = REQUIRED_NODES.filter((n) => !nodes.has(n));
  if (missing.length) throw new Error(`Modelde eksik düğüm: ${missing.join(', ')}`);
  // Cam çift yüzlü dışa aktarılır; arka yüzler koyu mavi görünmesin diye derinlik yazmaz.
  for (const o of nodes.values()) {
    if (o instanceof THREE.Mesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.transparent) m.depthWrite = false;
  }
  return { nodes };
}

/** Modeli bir kez yükler (aynı adres için önbellekli); sözleşmedeki düğümler eksikse hata. */
export function loadCarModel(url: string): Promise<CarModelAsset> {
  let p = cache.get(url);
  if (!p) {
    p = new GLTFLoader().loadAsync(url).then((gltf) => assetFromScene(gltf.scene));
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}

interface RigCorner {
  /** Göbekte, tekerlek ekseni yönünde. */
  readonly group: THREE.Group;
  /** Dönüş (three yerel z ekseni etrafında). */
  readonly spinner: THREE.Group;
  readonly tire: THREE.Object3D;
  readonly rimStock: THREE.Object3D;
  readonly rimForged: THREE.Object3D;
  readonly disc: THREE.Object3D;
  readonly caliper: THREE.Object3D;
  readonly stripe: THREE.Mesh;
  readonly side: 1 | -1;
}

export class CarRig {
  /** Gövde grubu: konumu ve yönelimi fizik referans çerçevesinin pozudur. */
  readonly group = new THREE.Group();
  /** Gövde kabuğu düğümü (hayalet ve saydamlık için). */
  readonly shell: THREE.Object3D;
  /** Saydam gövde seçeneğinin değiştirdiği (bu düzeneğe ait) malzemeler. */
  readonly shellMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly parts = new Map<string, THREE.Object3D>();
  private readonly corners: RigCorner[] = [];
  private readonly owned: Array<THREE.Material | THREE.BufferGeometry> = [];
  private visual: VisualState | null = null;
  private readonly out = new THREE.Vector3();
  private readonly nominal = new THREE.Vector3();

  constructor(asset: CarModelAsset) {
    const tpl = (n: string): THREE.Object3D => asset.nodes.get(n)!.clone();
    for (const n of [...BODY_NODES, ...PART_NODES]) {
      const o = tpl(n);
      this.group.add(o);
      if ((PART_NODES as readonly string[]).includes(n)) this.parts.set(n, o);
    }
    this.shell = this.group.getObjectByName('body')!;
    for (const n of ['body', 'mirrors']) {
      this.group.getObjectByName(n)!.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const own = mats.map((m) => {
          if (!(m instanceof THREE.MeshStandardMaterial) || m.transparent) return m;
          const c = m.clone();
          this.shellMaterials.push(c);
          this.owned.push(c);
          return c;
        });
        o.material = Array.isArray(o.material) ? own : own[0]!;
      });
    }

    const stripeGeom = new THREE.TorusGeometry(0.86, 0.028, 8, 72);
    this.owned.push(stripeGeom);
    for (let i = 0; i < 4; i++) {
      const side: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const group = new THREE.Group();
      const spinner = new THREE.Group();
      const mirror = new THREE.Group();
      // Sağ köşede fizik y yansıtılır (three z): jantın dış yüzü dışa, kaliper arkada kalır.
      mirror.scale.z = side;
      group.add(spinner);
      spinner.add(mirror);
      const tire = tpl('tire'), rimStock = tpl('rim-stock'), rimForged = tpl('rim-forged'), disc = tpl('brake-disc'), caliper = tpl('caliper');
      const stripeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
      this.owned.push(stripeMat);
      const stripe = new THREE.Mesh(stripeGeom, stripeMat);
      mirror.add(tire, rimStock, rimForged, disc, stripe);
      // Kaliper dönmez: göbek grubunda, yansıtılmış.
      const calMirror = new THREE.Group();
      calMirror.scale.z = side;
      calMirror.add(caliper);
      group.add(calMirror);
      this.group.add(group);
      this.corners.push({ group, spinner, tire, rimStock, rimForged, disc, caliper, stripe, side });
    }
  }

  /** Parça düğümleri, jant tipi, lastik ölçüsü ve hamur işareti. */
  applyVisual(v: VisualState): void {
    this.visual = v;
    const show = (n: string, on: boolean): void => { this.parts.get(n)!.visible = on; };
    show('rear-wing', v.rearWing);
    show('front-splitter', v.frontSplitter);
    show('roll-cage', v.rollCage);
    show('seat-stock-left', v.driverSeat === 'stock');
    show('seat-bucket-left', v.driverSeat === 'bucket');
    show('seat-stock-right', v.passengerSeat);
    this.corners.forEach((c, i) => {
      const axle = i < 2 ? 'front' : 'rear';
      const R = v.tire[axle].radius, W = v.tire[axle].width, rr = v.rimRadius / UNIT_RIM_RADIUS;
      c.tire.scale.set(R, R, W);
      c.rimStock.scale.set(rr, rr, W);
      c.rimForged.scale.set(rr, rr, W);
      c.disc.scale.set(R, R, W);
      c.caliper.scale.set(R, R, W);
      c.stripe.scale.set(R, R, W);
      c.stripe.position.z = -0.505 * W; // dış yanak (fizik +y = three −z); konum ölçekten etkilenmez
      c.rimStock.visible = v.rim[axle] === 'stock';
      c.rimForged.visible = v.rim[axle] === 'forged';
      const cmp = v.compound[axle];
      c.stripe.visible = cmp !== null;
      if (cmp) (c.stripe.material as THREE.MeshStandardMaterial).color.setHex(COMPOUND_COLORS[cmp]);
    });
  }

  /**
   * Tekerlek pozu, gövde referans çerçevesinde (fizik koordinatı).
   * @param axleOut tekerlek ekseni, DIŞA bakan (sol köşede +y yönlü)
   * @param spin tekerleğin dönüş açısı, rad (pozitif: ileri yuvarlanma, fizik +y etrafında)
   */
  setWheel(i: number, hub: XYZ, axleOut: XYZ, spin: number): void {
    const c = this.corners[i]!;
    physicsToThreePosition(hub, c.group.position);
    this.nominal.set(0, 0, -c.side); // birim modelin dış ekseni (three); sağda yansıtma sonrası +z
    physicsToThreePosition(axleOut, this.out);
    c.group.quaternion.setFromUnitVectors(this.nominal, this.out.normalize());
    // Grup çerçevesinde fizik +y (aracın solu) iki tarafta da three −z'dir.
    c.spinner.rotation.z = -spin;
  }

  /** Köşenin göbek merkezinin dünya konumu (three). */
  wheelWorldPosition(i: number, out: THREE.Vector3): THREE.Vector3 {
    return this.corners[i]!.group.getWorldPosition(out);
  }

  /** Köşenin lastik nesnesi (dünya matrisi testlerde tekerlek yönelimini denetler). */
  tireObject(i: number): THREE.Object3D {
    return this.corners[i]!.tire;
  }

  /** Lastik genişliği, m (son `applyVisual`'dan). */
  tireWidth(i: number): number {
    return this.visual ? this.visual.tire[i < 2 ? 'front' : 'rear'].width : 0.225;
  }

  setXray(on: boolean, opacity = 0.22): void {
    for (const m of this.shellMaterials) {
      m.transparent = on;
      m.opacity = on ? opacity : 1;
      m.depthWrite = !on;
      m.needsUpdate = true;
    }
  }

  /** Yalnızca bu düzeneğin kendi malzeme ve geometrilerini bırakır (model önbellekte kalır). */
  dispose(): void {
    for (const o of this.owned) o.dispose();
  }
}
