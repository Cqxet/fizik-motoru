/**
 * Aşama 8: E46 M3 kataloğu ile kurulum, ayar olanakları, ayar profilleri ve
 * disiplin hazır ayarları.
 *
 * Beklenen değerler testten önce kapalı biçimde bilinir: kütle farkı
 * (eklenen − kaldırılan elemanlar), ön yük = statik yük + k_t·Δh,
 * amortisör ölçeği formülü. Hazır ayarların disiplin ölçütlerine etkisi
 * game-client/test/disciplines.test.ts'de sınanır.
 */
import { describe, expect, it } from 'vitest';
import {
  FlatGround,
  SURFACES,
  Vehicle,
  World,
  COMPOUNDS,
  staticPreloads,
  type VehicleControls,
  type VehicleParams,
} from '@ccs/physics-core';
import { E46_M3_CATALOG, damperScale, e46M3EuModel, type PartDefinition } from '@ccs/vehicle-data';
import {
  DISCIPLINES,
  IncompatibleBuildError,
  InvalidSetupError,
  applySetup,
  buildVehicle,
  currentSetup,
  disciplinePreset,
  emptySetup,
  validateSetup,
  type BaseVehicle,
  type SetupProfile,
} from '@ccs/tuning-system';

const model = e46M3EuModel();
const base: BaseVehicle = { id: model.id, params: model.params, massElements: model.massElements, slots: model.slots, adjustability: model.adjustability };
const cat = new Map(E46_M3_CATALOG.map((p) => [p.id, p]));
const parts = (...ids: string[]): PartDefinition[] => ids.map((id) => { const p = cat.get(id); if (!p) throw new Error(id); return p; });
const FULL = ['coilover-street-front', 'coilover-street-rear', 'camber-plates-front', 'arb-adjustable-front', 'arb-adjustable-rear'];
const DEG = Math.PI / 180;
const setup = (front: SetupProfile['front'], rear: SetupProfile['rear'] = {}): SetupProfile => ({ ...emptySetup('t'), front, rear });

/** Düz zeminde oturtup 3 m/s'de yuvarlar; köşe sıkışmalarının ortalaması (Aşama 5 tuning.test ile aynı yöntem). */
function settle(params: VehicleParams): number[] {
  const world = new World({ frequency: 240, invariantPolicy: 'throw' });
  const veh = new Vehicle(params, new FlatGround(SURFACES.dryAsphalt));
  veh.attach(world);
  veh.placeOnGround(0, 0, 0);
  const ctl: VehicleControls = { throttle: 0, clutch: 0, gear: 0, ignition: false, starter: false, steering: 0, brake: 0, handbrake: 0 };
  const step = (n: number, each?: () => void): void => { for (let i = 0; i < n; i++) { veh.controls = ctl; world.step(); each?.(); } };
  step(240);
  veh.body.linearVelocity.set(3, 0, 0);
  veh.powertrain.drivetrain.wheelSpeeds.forEach((_, i, w) => { w[i] = 3 / (params.tires[i]!.mf.UNLOADED_RADIUS - 0.01); });
  step(3 * 240);
  const q = [0, 0, 0, 0];
  step(240, () => { for (let i = 0; i < 4; i++) q[i] = q[i]! + veh.corners[i]!.q / 240; });
  return q;
}

describe('katalog × E46 kurulumu', () => {
  it('her parça tek başına E46\'ya takılır; kütle farkı = eklenen − kaldırılan elemanlar (1e-9)', () => {
    for (const p of E46_M3_CATALOG) {
      const { report } = buildVehicle(base, [p]);
      const removed = p.massRemoved.reduce((s, n) => s + model.massElements.find((e) => e.name === n)!.mass, 0);
      let wheelDelta = 0;
      for (const e of p.effects) if (e.kind === 'wheel') wheelDelta += 2 * (e.mass.value - (e.axle === 'front' ? 21 : 23));
      const expected = p.massAdded.reduce((s, m) => s + m.mass.value, 0) - removed + wheelDelta;
      expect(report.massDelta, p.id).toBeCloseTo(expected, 9);
    }
  });

  it('kabuk koltuk + yolcu koltuğu sökümü: −35 kg, ön aks payı ve CoG yüksekliği beklenen yönde', () => {
    const { report } = buildVehicle(base, parts('seat-bucket-driver', 'seat-passenger-removed'));
    expect(report.massDelta).toBeCloseTo(9 - 22 - 22, 9);
    // Seri koltuklar CoG'nin arkasında (x 1.2 m < 1.374 m) ve altında (z 0.42 m < 0.47 m):
    // kaldırılınca ön aks payı artar ve CoG biraz YÜKSELİR (hafifletmenin bilinen yan etkisi).
    expect(report.frontWeightFraction).toBeGreaterThan(0.503);
    expect(report.massProperties.centerOfMass.z).toBeGreaterThan(model.params.massProperties.centerOfMass.z);
  });

  it('aynı parametreyi iki parça değiştiremez: coilover + alçaltma yayı aynı aksta reddedilir', () => {
    expect(() => buildVehicle(base, parts('coilover-street-front', 'lowering-springs-front'))).toThrow(IncompatibleBuildError);
    try { buildVehicle(base, parts('coilover-street-front', 'lowering-springs-front')); } catch (e) {
      expect((e as IncompatibleBuildError).issues.some((i) => i.message.includes('spring:front'))).toBe(true);
    }
    // Farklı akslarda sorun yok.
    expect(() => buildVehicle(base, parts('coilover-street-front', 'lowering-springs-rear'))).not.toThrow();
  });

  it('lastik hamuru, LSD ve son çevrim etkileri fizik parametrelerine geçer', () => {
    const { params } = buildVehicle(base, parts('tires-semiSlick-front', 'tires-drift-rear', 'lsd-plate-15way', 'final-drive-391'));
    expect(params.compounds[0]).toBe(COMPOUNDS.semiSlick);
    expect(params.compounds[1]).toBe(COMPOUNDS.semiSlick);
    expect(params.compounds[2]).toBe(COMPOUNDS.drift);
    expect(params.drivetrain.rearAxle!.finalDriveRatio).toBe(3.91);
    expect(params.drivetrain.rearAxle!.differential).toEqual({ type: 'clutch-lsd', preloadTorque: 60, accelLocking: 0.5, coastLocking: 0.25 });
    // Seri araç değişmedi.
    expect(model.params.compounds[0]).toBe(COMPOUNDS.street);
  });
});

describe('ayar olanakları', () => {
  it('seri E46: lastik basıncı, ön/arka toe, arka kamber; parçalar yenilerini ekler ve kaynağı kaydedilir', () => {
    const stock = buildVehicle(base, []);
    expect(stock.adjustability.front.rideHeight).toBeUndefined();
    expect(stock.adjustability.front.camber).toBeUndefined();
    expect(stock.adjustmentSources).toMatchObject({ 'front.toe': 'seri', 'rear.toe': 'seri', 'rear.camber': 'seri', tirePressure: 'seri' });
    const full = buildVehicle(base, parts(...FULL));
    expect(full.adjustability.front.rideHeight).toBeDefined();
    expect(full.adjustability.rear.damper?.clicks.value).toBe(16);
    expect(full.adjustability.front.antiRollBarRates?.value).toEqual([30000, 38000, 46000]);
    expect(full.adjustmentSources).toMatchObject({
      'front.rideHeight': 'coilover-street-front', 'front.camber': 'camber-plates-front', 'rear.antiRollBarRates': 'arb-adjustable-rear', 'rear.camber': 'seri',
    });
  });

  it('aynı aks ve ayarı iki parça sağlayamaz', () => {
    const other: PartDefinition = { ...cat.get('camber-plates-front')!, id: 'camber-2', slot: 'driver' };
    expect(() => buildVehicle(base, [cat.get('camber-plates-front')!, other])).toThrow(/front\.camber/);
  });
});

describe('ayar profili', () => {
  const full = buildVehicle(base, parts(...FULL));

  it('geçersiz ayarlar sessizce kırpılmaz: aralık dışı, ızgara dışı, olanaksız, tamsayı olmayan tık', () => {
    const stock = buildVehicle(base, []);
    const paths = (s: SetupProfile, b = stock) => validateSetup(s, b.adjustability).map((i) => i.path);
    expect(paths(setup({ camber: -2 * DEG }))).toEqual(['front.camber']); // seri araçta ön kamber yok
    expect(paths(setup({}, { camber: -3 * DEG }))).toEqual(['rear.camber']); // aralık dışı
    expect(paths(setup({}, { camber: -1.83 * DEG }))).toEqual(['rear.camber']); // 0.05° ızgarasında değil
    expect(paths(setup({ tirePressure: 400e3 }))).toEqual(['front.tirePressure']);
    expect(paths(setup({ damperClick: 3.5 }), full)).toEqual(['front.damperClick']);
    expect(paths(setup({ antiRollBarIndex: 3 }), full)).toEqual(['front.antiRollBarIndex']);
    expect(() => applySetup(stock, setup({ rideHeight: -0.01 }))).toThrow(InvalidSetupError);
  });

  it('currentSetup → applySetup kurulumu değiştirmez (seri ve tam donanım)', () => {
    for (const b of [buildVehicle(base, []), full]) {
      const p = applySetup(b, currentSetup(b));
      expect(p.tirePressures).toEqual(b.params.tirePressures);
      expect(p.antiRollBars).toEqual(b.params.antiRollBars);
      for (let i = 0; i < 4; i++) {
        expect(p.corners[i]!.geometry.staticCamber).toBeCloseTo(b.params.corners[i]!.geometry.staticCamber, 12);
        expect(p.corners[i]!.geometry.staticToe).toBeCloseTo(b.params.corners[i]!.geometry.staticToe, 12);
        expect(p.corners[i]!.damper).toEqual(b.params.corners[i]!.damper);
        expect(p.corners[i]!.spring.preload).toBeCloseTo(b.params.corners[i]!.spring.preload, 6);
      }
    }
  });

  it('kamber, toe, basınç, viraj demiri deliği ve amortisör tıkı parametrelere doğru geçer', () => {
    const s = setup(
      { camber: -2.5 * DEG, toe: -0.1 * DEG, tirePressure: 220e3, antiRollBarIndex: 0, damperClick: 0 },
      { camber: -1.5 * DEG, tirePressure: 260e3, antiRollBarIndex: 3, damperClick: 15 },
    );
    const p = applySetup(full, s);
    expect(p.corners[0]!.geometry.staticCamber).toBeCloseTo(-2.5 * DEG, 12);
    expect(p.corners[1]!.geometry.staticCamber).toBeCloseTo(-2.5 * DEG, 12);
    expect(p.corners[3]!.geometry.staticCamber).toBeCloseTo(-1.5 * DEG, 12);
    expect(p.corners[1]!.geometry.staticToe).toBeCloseTo(-0.1 * DEG, 12);
    expect(p.tirePressures).toEqual([220e3, 220e3, 260e3, 260e3]);
    expect(p.antiRollBars).toEqual({ front: 30000, rear: 32000 });
    const d = full.adjustability.front.damper!;
    const f0 = full.params.corners[0]!.damper, f1 = p.corners[0]!.damper;
    expect(f1.reboundSlow).toBeCloseTo(f0.reboundSlow * damperScale(d, 0), 9);
    expect(f1.reboundFast).toBeCloseTo(f0.reboundFast * damperScale(d, 0), 9);
    expect(f1.bumpSlow).toBe(f0.bumpSlow); // yalnız açılma ayarlı
    expect(p.corners[2]!.damper.reboundSlow).toBeCloseTo(full.params.corners[2]!.damper.reboundSlow * 1.8, 9);
    // Girdi kurulum değişmedi.
    expect(full.params.antiRollBars).toEqual({ front: 38000, rear: 20000 });
  });

  it('sürüş yüksekliği: ön yük = statik yük + k_t·Δh (1e-9); yuvarlanırken ölçülen alçalma beklenenin %94–102\'si', () => {
    const dh = -0.035;
    const p = applySetup(full, setup({ rideHeight: dh }, { rideHeight: dh }));
    const pre = staticPreloads(full.params.massProperties, full.params.corners);
    for (let i = 0; i < 4; i++) {
      const c = p.corners[i]!;
      expect(c.spring.preload).toBeCloseTo(pre[i]! + c.spring.rate * c.spring.motionRatio ** 2 * dh, 6);
    }
    // Kutudan çıktığı ayar −20 mm; −35 mm'ye inince her köşe 15 mm daha sıkışmalı (Aşama 5'teki yuvarlanma yöntemi).
    const q0 = settle(full.params), q1 = settle(p);
    for (let i = 0; i < 4; i++) {
      const ratio = (q1[i]! - q0[i]!) / 0.015;
      expect(ratio, `köşe ${i}`).toBeGreaterThan(0.94);
      expect(ratio, `köşe ${i}`).toBeLessThan(1.02);
    }
  }, 30_000);

  it('parça sökülünce artık geçersiz ayar validateSetup ile yakalanır', () => {
    const s = setup({ rideHeight: -0.02 });
    expect(validateSetup(s, full.adjustability)).toEqual([]);
    expect(validateSetup(s, buildVehicle(base, []).adjustability).map((i) => i.path)).toEqual(['front.rideHeight']);
  });
});

describe('disiplin hazır ayarları', () => {
  const stock = buildVehicle(base, []);
  const full = buildVehicle(base, parts(...FULL));

  it('her hazır ayar kurulumun olanaklarına uyar ve her değişikliğin gerekçesi yazılıdır', () => {
    for (const b of [stock, full]) {
      for (const d of DISCIPLINES) {
        const pr = disciplinePreset(d, b);
        expect(validateSetup(pr.setup, b.adjustability), d).toEqual([]);
        expect(pr.rationale.length, d).toBeGreaterThan(0);
      }
    }
    // Seri araçta ayarlanamayan büyüklük gerekçede söylenir.
    expect(disciplinePreset('drift', stock).rationale.some((r) => r.startsWith('Ön kamber: bu kurulumda ayarlanamıyor'))).toBe(true);
  });
});
