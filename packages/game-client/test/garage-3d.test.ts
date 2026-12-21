/**
 * Aşama 10: garajın canlı 3B görünümünün hesap tarafı.
 *  - Statik duruş fizikten gelir ve ayarlara doğru tepki verir.
 *  - Takılı parçalar ve ayarlar görünür duruma / göstergelere doğru eşlenir.
 *  - Model dosyası düğüm sözleşmesini ve ölçüleri karşılar.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { toBar, toDeg } from '@ccs/units';
import { E46_M3_EU_SPECS } from '@ccs/vehicle-data';
import { emptySetup, type SetupProfile } from '@ccs/tuning-system';
import { defaultGarageContext, defaultWheelSpec, setupControls } from '../src/garage/context.ts';
import { resolveBuild, type SavedBuild } from '../src/garage/garage.ts';
import { computeStaticPose, type StaticPose } from '../src/garage/static-pose.ts';
import { AERO_REFERENCE_SPEED, aeroLoads, compareIndicators, etrtoWidth, indicators, visualState } from '../src/garage/visual-state.ts';
import { MODEL_URL_PATH, REQUIRED_NODES, UNIT_RIM_RADIUS, WHEEL_NODES } from '../src/garage/model-contract.ts';

const ctx = defaultGarageContext();
const baseId = [...ctx.bases.keys()][0]!;
const G = 9.80665;

function saved(parts: string[], setup: SetupProfile = emptySetup()): SavedBuild {
  return { schemaVersion: 1, id: 't', name: 't', baseVehicleId: baseId, parts, setup };
}
/** Ayar denetiminin geçerli bir değeri (kaydırıcı konumu). */
function controlValue(parts: string[], path: string, pick: (steps: number) => number): number {
  const { build } = resolveBuild(saved(parts), ctx);
  const c = setupControls(build).find((x) => x.path === path);
  if (!c) throw new Error(`denetim yok: ${path}`);
  return c.valueAt(pick(c.steps));
}
const poseCache = new Map<string, StaticPose>();
function pose(parts: string[], front: SetupProfile['front'] = {}, rear: SetupProfile['rear'] = {}): StaticPose {
  const key = JSON.stringify([parts, front, rear]);
  if (!poseCache.has(key)) poseCache.set(key, computeStaticPose(resolveBuild(saved(parts, { ...emptySetup(), front, rear }), ctx).params));
  return poseCache.get(key)!;
}

const COILOVERS = ['coilover-street-front', 'coilover-street-rear'];

describe('statik duruş (fizikten)', () => {
  const stock = pose([]);

  it('seri araç tasarım duruşunda oturur: dengede, simetrik, yükler ağırlığı taşır', () => {
    const { params } = resolveBuild(saved([]), ctx);
    expect(Math.abs(stock.residualVerticalSpeed)).toBeLessThan(1e-3);
    expect(Math.abs(stock.bodyHeightFront)).toBeLessThan(0.005);
    expect(Math.abs(stock.bodyHeightRear)).toBeLessThan(0.005);
    expect(Math.abs(stock.roll)).toBeLessThan(1e-4);
    expect(stock.corners[0].load).toBeCloseTo(stock.corners[1].load, -1);
    expect(stock.corners[2].load).toBeCloseTo(stock.corners[3].load, -1);
    const W = params.massProperties.mass * G;
    expect((stock.frontAxleLoad + stock.rearAxleLoad) / W).toBeGreaterThan(0.995);
    expect((stock.frontAxleLoad + stock.rearAxleLoad) / W).toBeLessThan(1.005);
    // Statik ön aks payı kütle merkezinden gelen değerle aynı (BMW: %50.4 → model).
    const { build } = resolveBuild(saved([]), ctx);
    expect(stock.frontLoadFraction).toBeCloseTo(build.report.frontWeightFraction, 2);
    // Sol köşede tekerlek ekseni +y, sağda −y (dışa).
    expect(stock.corners[0].axleOut.y).toBeGreaterThan(0.99);
    expect(stock.corners[1].axleOut.y).toBeLessThan(-0.99);
  });

  it('belirlenimci: aynı kurulum aynı duruş', () => {
    const again = computeStaticPose(resolveBuild(saved([]), ctx).params);
    expect(again).toEqual(stock);
  });

  it('coilover yükseklik ayarı gövdeyi ayar kadar alçaltır (±3 mm) ve kütle merkezi iner', () => {
    const lowF = controlValue(COILOVERS, 'front.rideHeight', () => 0);
    const lowR = controlValue(COILOVERS, 'rear.rideHeight', () => 0);
    const mid = pose(COILOVERS, { rideHeight: 0 }, { rideHeight: 0 });
    const low = pose(COILOVERS, { rideHeight: lowF }, { rideHeight: lowR });
    expect(lowF).toBeCloseTo(-0.040, 6);
    expect(low.bodyHeightFront - mid.bodyHeightFront).toBeCloseTo(lowF, 2);
    expect(Math.abs(low.bodyHeightFront - mid.bodyHeightFront - lowF)).toBeLessThan(0.003);
    expect(Math.abs(low.bodyHeightRear - mid.bodyHeightRear - lowR)).toBeLessThan(0.003);
    expect(low.centerOfMassHeight).toBeLessThan(mid.centerOfMassHeight - 0.03);
    // Yalnız ön alçalınca burun aşağı (pozitif yunuslama artar).
    const noseDown = pose(COILOVERS, { rideHeight: lowF }, { rideHeight: 0 });
    expect(noseDown.pitch).toBeGreaterThan(mid.pitch + 0.005);
  });

  it('kamber ayarı yerdeki kamberde görünür (fark ayar farkı kadar)', () => {
    const parts = ['camber-plates-front'];
    const a = controlValue(parts, 'front.camber', () => 0);
    const b = controlValue(parts, 'front.camber', (n) => n);
    const pa = pose(parts, { camber: a }), pb = pose(parts, { camber: b });
    // Sol köşe: yerdeki kamber farkı ≈ statik kamber farkı (sıkışma aynı kaldığı sürece).
    expect(toDeg(pa.corners[0].camber - pb.corners[0].camber)).toBeCloseTo(toDeg(a - b), 1);
    // Sağ köşe aynı büyüklükte (ayna).
    expect(pa.corners[1].camber).toBeCloseTo(-pa.corners[0].camber, 4);
    // Tekerlek ekseninin z bileşeni kamberi taşır (görsel bu ekseni kullanır).
    expect(Math.asin(pa.corners[0].axleOut.z)).toBeCloseTo(-pa.corners[0].camber, 2);
  });

  it('toe ayarı tekerlek eksenine yansır (pozitif: önü içe)', () => {
    const t = controlValue([], 'rear.toe', (n) => n);
    const p = pose([], {}, { toe: t });
    expect(p.corners[2].toe).toBeCloseTo(t, 3);
    expect(p.corners[3].toe).toBeCloseTo(t, 3);
  });

  it('kabuk koltuk ve yolcu koltuğu sökümü kütle merkezini ve ön payını değiştirir', () => {
    const p = pose(['seat-bucket-driver', 'seat-passenger-removed']);
    expect(p.corners[0].load).not.toBeCloseTo(p.corners[1].load, -1);
    expect(p.frontAxleLoad + p.rearAxleLoad).toBeLessThan(stock.frontAxleLoad + stock.rearAxleLoad);
  });
});

describe('görünür durum ve canlı göstergeler', () => {
  const wheels = defaultWheelSpec();

  it('ETRTO ölçüsünden kesit genişliği', () => {
    expect(etrtoWidth('225/45 ZR18')).toBeCloseTo(0.225, 9);
    expect(etrtoWidth('255/40 ZR18')).toBeCloseTo(0.255, 9);
    expect(() => etrtoWidth('18 inç')).toThrow();
  });

  it('seri araç: seri jant ve lastik, parça düğümleri kapalı, BMW ölçüleri', () => {
    const { params } = resolveBuild(saved([]), ctx);
    const v = visualState(params, [], wheels);
    expect(v).toMatchObject({
      rim: { front: 'stock', rear: 'stock' }, compound: { front: null, rear: null },
      rearWing: false, frontSplitter: false, rollCage: false, driverSeat: 'stock', passengerSeat: true,
    });
    expect(v.tire.front.width).toBeCloseTo(0.225, 9);
    expect(v.tire.rear.width).toBeCloseTo(0.255, 9);
    expect(v.rimRadius).toBeCloseTo(E46_M3_EU_SPECS.wheels.rimDiameter.value / 2, 9);
    expect(v.tire.front.radius).toBe(params.tires[0].mf.UNLOADED_RADIUS);
    // Birim jant modeli seri jant/lastik oranına uyar (jant yatağı lastik iç çapında).
    expect(v.rimRadius / v.tire.front.radius).toBeCloseTo(UNIT_RIM_RADIUS, 1);
  });

  it('takılı parçalar görünür düğümlere eşlenir', () => {
    const ids = ['rear-wing-gt', 'front-splitter', 'roll-cage-bolt-in', 'seat-bucket-driver', 'seat-passenger-removed',
      'wheels-forged-front', 'tires-semiSlick-front', 'tires-drift-rear'];
    const parts = ids.map((id) => ctx.catalog.get(id)!);
    const { params } = resolveBuild(saved(ids), ctx);
    const v = visualState(params, parts, wheels);
    expect(v).toMatchObject({
      rim: { front: 'forged', rear: 'stock' }, compound: { front: 'semiSlick', rear: 'drift' },
      rearWing: true, frontSplitter: true, rollCage: true, driverSeat: 'bucket', passengerSeat: false,
    });
  });

  it('göstergeler fizik parametrelerinden: LSD, son çevrim, yay, ARB deliği, basınç, aero', () => {
    const ids = ['lsd-plate-15way', 'final-drive-391', 'arb-adjustable-front', ...COILOVERS, 'rear-wing-gt'];
    const parts = ids.map((id) => ctx.catalog.get(id)!);
    const holes = controlValue(ids, 'front.antiRollBarIndex', (n) => n);
    const pressure = controlValue(ids, 'front.tirePressure', () => 0);
    const setup: SetupProfile = { ...emptySetup(), front: { antiRollBarIndex: holes, tirePressure: pressure, damperClick: 3 }, rear: {} };
    const r = resolveBuild(saved(ids, setup), ctx);
    const v = visualState(r.params, parts, wheels);
    const ind = new Map(indicators(r.build, r.params, setup, v, null).map((i) => [i.id, i]));
    expect(ind.get('finalDrive')!.value).toBeCloseTo(3.91, 2);
    expect(ind.get('diff')!.text).toMatch(/LSD/);
    expect(ind.get('damper.front')!.text).toBe('4 / 16');
    expect(ind.get('arb.front')!.text).toMatch(new RegExp(`^delik ${holes + 1} / ${holes + 1},`));
    expect(ind.get('arb.front')!.value).toBeCloseTo(r.params.antiRollBars.front / 1000, 6);
    expect(ind.get('pressure.front')!.value).toBeCloseTo(toBar(r.params.tirePressures[0]), 6);
    const c = r.params.corners[0];
    expect(ind.get('spring.front')!.value).toBeCloseTo((c.spring.rate * c.spring.motionRatio ** 2) / 1000, 6);
    // Kanat arka bastırmayı artırır; göstergede ve aero hesabında aynı değer.
    const stock = resolveBuild(saved([]), ctx).params;
    expect(aeroLoads(r.params, AERO_REFERENCE_SPEED).rear).toBeGreaterThan(aeroLoads(stock, AERO_REFERENCE_SPEED).rear + 300);
    expect(ind.get('aero.rear')!.value).toBeCloseTo(aeroLoads(r.params, AERO_REFERENCE_SPEED).rear, 6);
  });

  it('duruş verilince ölçülen göstergeler eklenir; önce/sonra karşılaştırması farkı verir', () => {
    const r0 = resolveBuild(saved([]), ctx);
    const v0 = visualState(r0.params, [], wheels);
    const before = indicators(r0.build, r0.params, emptySetup(), v0, pose([]));
    const parts = ['lowering-springs-front', 'lowering-springs-rear'];
    const r1 = resolveBuild(saved(parts), ctx);
    const v1 = visualState(r1.params, parts.map((id) => ctx.catalog.get(id)!), wheels);
    const after = indicators(r1.build, r1.params, emptySetup(), v1, pose(parts));
    const cmp = compareIndicators(before, after);
    const dh = cmp.get('rideHeight.front')!;
    expect(dh.changed).toBe(true);
    expect(dh.delta!).toBeLessThan(-25); // 30 mm alçaltma yayı, mm
    expect(dh.delta!).toBeGreaterThan(-35);
    expect(cmp.get('spring.front')!.changed).toBe(true);
    expect(cmp.get('finalDrive')!.changed).toBe(false);
    expect(cmp.get('compound.front')!.changed).toBe(false);
  });
});

describe('model dosyası (generate_coupe.py çıktısı)', () => {
  const glb = readFileSync(new URL(`../public/${MODEL_URL_PATH}`, import.meta.url));
  const jsonLen = glb.readUInt32LE(12);
  const gltf = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8')) as {
    nodes: { name: string; mesh?: number; translation?: number[]; rotation?: number[]; scale?: number[] }[];
    meshes: { primitives: { attributes: { POSITION: number } }[] }[];
    accessors: { min: number[]; max: number[] }[];
  };
  const bounds = (name: string): { min: number[]; max: number[] } => {
    const n = gltf.nodes.find((x) => x.name === name)!;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const p of gltf.meshes[n.mesh!]!.primitives) {
      const a = gltf.accessors[p.attributes.POSITION]!;
      for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k]!, a.min[k]!); max[k] = Math.max(max[k]!, a.max[k]!); }
    }
    return { min, max };
  };

  it('glTF ikili başlığı ve sözleşmedeki bütün düğümler, dönüşümsüz', () => {
    expect(glb.toString('ascii', 0, 4)).toBe('glTF');
    const names = new Set(gltf.nodes.map((n) => n.name));
    for (const n of REQUIRED_NODES) expect(names.has(n), n).toBe(true);
    // Düğümler fizik referans çerçevesinde üretilir: ek dönüşüm yok.
    for (const n of gltf.nodes) expect(n.translation ?? n.rotation ?? n.scale, n.name).toBeUndefined();
  });

  it('gövde BMW ölçülerinde (three: x ileri, y yukarı, z = −fizik y), orijin arka aks altında zeminde', () => {
    const S = E46_M3_EU_SPECS.dimensions;
    const b = bounds('body');
    expect(b.max[0]! - b.min[0]!).toBeCloseTo(S.length.value, 2);
    expect(b.max[1]!).toBeCloseTo(S.heightUnladen.value, 2);
    expect(b.max[2]! - b.min[2]!).toBeLessThanOrEqual(S.width.value);
    expect(b.max[2]! - b.min[2]!).toBeGreaterThan(S.width.value - 0.04);
    expect(b.min[1]!).toBeGreaterThan(0.1); // yerden yükseklik
    // Ön aks dingil mesafesi kadar önde: ön çıkıntı arka çıkıntıdan kısa (E46 düzeni).
    expect(b.max[0]! - S.wheelbase.value).toBeLessThan(-b.min[0]!);
  });

  it('tekerlek parçaları birim boyutta (dış yarıçap 1, genişlik ≤ 1)', () => {
    for (const n of WHEEL_NODES) {
      const b = bounds(n);
      expect(Math.max(b.max[0]!, -b.min[0]!, b.max[1]!, -b.min[1]!), n).toBeLessThanOrEqual(1.0001);
      expect(b.max[2]! - b.min[2]!, n).toBeLessThanOrEqual(1.0001);
    }
    expect(bounds('tire').max[0]!).toBeCloseTo(1, 3);
  });
});
