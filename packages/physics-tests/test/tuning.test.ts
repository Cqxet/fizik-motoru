/**
 * Modifiye sistemi (tuning-system) entegrasyon testleri: temel araç +
 * parçalar → VehicleParams; dinamik kütle, sürüş yüksekliği ve parça
 * etkilerinin fizik çekirdeğine doğru taşınması.
 *
 * Temel araç SENTETİKTİR (@ccs/dyno syntheticVehicle); gerçek araç verisi
 * değildir. Beklenen değerler testten önce kapalı biçimde hesaplanır:
 * paralel eksen teoremi (composeMassProperties), statik ön yük farkı /
 * tekerlek yay sabiti.
 */
import { describe, expect, it } from 'vitest';
import {
  FlatGround,
  Mat3,
  SURFACES,
  Vec3,
  Vehicle,
  World,
  addParallelAxisTerm,
  composeMassProperties,
  staticPreloads,
  thinRingYInertia,
  solidBoxInertia,
  type MassElement,
  type VehicleControls,
  type VehicleParams,
} from '@ccs/physics-core';
import { syntheticVehicle } from '@ccs/dyno';
import { validatePart, type PartDefinition, type PartEffect, type SourcedMassElement } from '@ccs/vehicle-data';
import { buildVehicle, IncompatibleBuildError, validateBaseVehicle, wheelElementName, type BaseVehicle } from '@ccs/tuning-system';

const est = (value: number, unit: string) => ({ value, unit, provenance: 'estimated' as const, note: 'test için sentetik değer' });
const estV = (v: readonly [number, number, number], unit: string) => ({ value: v, unit, provenance: 'estimated' as const, note: 'test için sentetik değer' });

/**
 * Sentetik aracın kütle elemanları: 4 tekerlek takımı (göbekte, ince çember),
 * yolcu koltuğu ve geri kalan gövde. Gövde elemanı, toplam params ile
 * birebir aynı kütle/CoG/atalet verecek biçimde (negatif paralel eksen
 * terimleriyle) türetilir.
 */
function baseVehicle(): BaseVehicle {
  const params = syntheticVehicle();
  const total = params.massProperties;
  const parts: MassElement[] = params.corners.map((c, i) => ({
    name: wheelElementName(i), mass: 22, centerOfMass: c.geometry.hubPosition.clone(), inertia: thinRingYInertia(22, 0.3, 0.22),
  }));
  parts.push({ name: 'seat-passenger', mass: 18, centerOfMass: new Vec3(1.2, 0.38, 0.45), inertia: solidBoxInertia(18, 0.5, 0.5, 0.8) });
  const mb = total.mass - parts.reduce((s, p) => s + p.mass, 0);
  const cb = total.centerOfMass.clone().scale(total.mass);
  for (const p of parts) cb.addScaled(p.centerOfMass, -p.mass);
  cb.scale(1 / mb);
  // I_gövde (kendi CoG'si) = I_toplam − Σ[I_i + m_i·PA(d_i)] − m_b·PA(d_b)
  const Ib = total.inertia.clone();
  const d = new Vec3();
  for (const p of parts) { Ib.addScaled(p.inertia, -1); addParallelAxisTerm(Ib, -p.mass, d.subVectors(p.centerOfMass, total.centerOfMass)); }
  addParallelAxisTerm(Ib, -mb, d.subVectors(cb, total.centerOfMass));
  parts.push({ name: 'body', mass: mb, centerOfMass: cb, inertia: Ib });
  return { id: 'sentetik', params, massElements: parts, slots: ['suspension-front', 'suspension-rear', 'wheels-front', 'wheels-rear', 'roll-cage', 'seat-passenger', 'rear-wing', 'differential'] };
}

function part(o: Partial<PartDefinition> & Pick<PartDefinition, 'id' | 'slot'>): PartDefinition {
  return {
    schemaVersion: 1, name: o.id, category: 'chassis', massAdded: [], massRemoved: [], effects: [],
    compatibility: { tags: [], requires: [], conflicts: [] }, ...o,
  };
}

const massEl = (name: string, m: number, c: readonly [number, number, number], I: readonly [number, number, number] = [0, 0, 0]): SourcedMassElement => ({
  name, mass: est(m, 'kg'), centerOfMass: estV(c, 'm'), inertiaDiagonal: estV(I, 'kg*m^2'),
});

/**
 * Aracı düz zeminde oturtur ve yavaşça yuvarlar; köşe sıkışmalarının (q)
 * yuvarlanırkenki ortalamasını döndürür. Durgun lastikte eğik süspansiyon
 * doğrultusunun iz değişimini yanal karkas yayı tutar (Aşama 3 raporu,
 * madde 4) ve sürüş yüksekliğini yapay olarak sertleştirir; birkaç metre
 * yuvarlanınca bu yanal sapma gevşer (gerçek araçta da ayar ölçümünden önce
 * araç bu yüzden yuvarlatılır).
 */
function settle(params: VehicleParams): number[] {
  const world = new World({ frequency: 240, invariantPolicy: 'throw' });
  const veh = new Vehicle(params, new FlatGround(SURFACES.dryAsphalt));
  veh.attach(world);
  veh.placeOnGround(0, 0, 0);
  const ctl: VehicleControls = { throttle: 0, clutch: 0, gear: 0, ignition: false, starter: false, steering: 0, brake: 0, handbrake: 0 };
  const step = (n: number, each?: () => void): void => { for (let i = 0; i < n; i++) { veh.controls = ctl; world.step(); each?.(); } };
  step(240);
  const v = 3;
  veh.body.linearVelocity.set(v, 0, 0);
  veh.powertrain.drivetrain.wheelSpeeds.forEach((_, i, w) => { w[i] = v / (params.tires[i]!.mf.UNLOADED_RADIUS - 0.01); });
  step(3 * 240);
  const q = [0, 0, 0, 0];
  step(240, () => { for (let i = 0; i < 4; i++) q[i] = q[i]! + veh.corners[i]!.q / 240; });
  return q;
}

describe('temel araç', () => {
  it('kütle elemanlarının toplamı params ile aynı; tekerlek elemanları var', () => {
    expect(validateBaseVehicle(baseVehicle())).toEqual([]);
  });

  it('parçasız kurulum seri aracı aynen verir', () => {
    const base = baseVehicle();
    const { params, report } = buildVehicle(base, []);
    expect(report.massDelta).toBeCloseTo(0, 9);
    expect(params.massProperties.centerOfMass.equals(base.params.massProperties.centerOfMass, 1e-9)).toBe(true);
    expect(params.massProperties.inertia.equals(base.params.massProperties.inertia, 1e-6)).toBe(true);
    expect(params.corners).toEqual(base.params.corners);
  });
});

describe('dinamik kütle', () => {
  it('roll cage: kütle, CoG ve atalet paralel eksen teoremiyle (1e-9); sökünce seri değerlere döner', () => {
    const base = baseVehicle();
    const cage = part({ id: 'cage', slot: 'roll-cage', massAdded: [massEl('kafes', 28, [1.0, 0, 0.85], [6, 3, 6])] });
    const { report } = buildVehicle(base, [cage]);
    const expected = composeMassProperties([
      ...base.massElements,
      { name: 'k', mass: 28, centerOfMass: new Vec3(1.0, 0, 0.85), inertia: Mat3.diagonal(6, 3, 6) },
    ]);
    expect(report.massDelta).toBeCloseTo(28, 9);
    expect(report.massProperties.centerOfMass.equals(expected.centerOfMass, 1e-12)).toBe(true);
    expect(report.massProperties.inertia.equals(expected.inertia, 1e-9)).toBe(true);
    // CoG yükselir ve öne kayar (kafesin konumuna doğru).
    const c0 = base.params.massProperties.centerOfMass;
    expect(report.massProperties.centerOfMass.z).toBeGreaterThan(c0.z);
    const back = buildVehicle(base, []).report.massProperties;
    expect(back.centerOfMass.equals(c0, 1e-12)).toBe(true);
  });

  it('hafif koltuk: seri koltuk kaldırılır, yenisi eklenir; kütle farkı tam olarak −10 kg', () => {
    const base = baseVehicle();
    const seat = part({ id: 'seat-light', slot: 'seat-passenger', massRemoved: ['seat-passenger'], massAdded: [massEl('koltuk', 8, [1.2, 0.38, 0.42])] });
    expect(buildVehicle(base, [seat]).report.massDelta).toBeCloseTo(-10, 9);
  });

  it('kaldırılacak eleman yoksa kurulum reddedilir', () => {
    const base = baseVehicle();
    const bad = part({ id: 'x', slot: 'roll-cage', massRemoved: ['yok-boyle-bir-sey'] });
    expect(() => buildVehicle(base, [bad])).toThrow(IncompatibleBuildError);
  });

  it('hafif jant: köşe asılı olmayan kütle ve dönme ataleti değişir, toplam kütle 2·Δm değişir, araçta tekerlek ataleti güncellenir', () => {
    const base = baseVehicle();
    const wheels = part({
      id: 'wheels-light', slot: 'wheels-front', category: 'wheels-tires',
      effects: [{ kind: 'wheel', axle: 'front', mass: est(18, 'kg'), spinInertia: est(0.85, 'kg*m^2') }],
    });
    const { params, report } = buildVehicle(base, [wheels]);
    expect(report.massDelta).toBeCloseTo(2 * (18 - 22), 9);
    expect(params.corners[0]!.unsprungMass).toBeCloseTo(base.params.corners[0]!.unsprungMass - 4, 12);
    expect(params.corners[0]!.spinInertia).toBe(0.85);
    expect(params.corners[2]).toEqual(base.params.corners[2]);
    const veh = new Vehicle(params, new FlatGround(SURFACES.dryAsphalt));
    expect(veh.powertrain.drivetrain.params.wheelInertia[0]).toBe(0.85);
  });
});

describe('sürüş yüksekliği', () => {
  it('yay değişmeden eklenen kütle aracı alçaltır: Δq ≈ ΔP_statik / k_tekerlek (%94–102)', () => {
    const base = baseVehicle();
    const ballast = part({ id: 'ballast', slot: 'roll-cage', massAdded: [massEl('balast', 100, [1.2, 0, 0.4])] });
    const built = buildVehicle(base, [ballast]).params;
    const q0 = settle(base.params), q1 = settle(built);
    const p0 = staticPreloads(base.params.massProperties, base.params.corners);
    const p1 = staticPreloads(built.massProperties, built.corners);
    for (let i = 0; i < 4; i++) {
      const c = built.corners[i]!;
      const expected = (p1[i]! - p0[i]!) / (c.spring.rate * c.spring.motionRatio ** 2);
      expect(expected).toBeGreaterThan(0.002);
      // Yuvarlanırken ölçülür (settle). Basit ΔP/k_t ifadesi süspansiyon
      // geometrisini içermez: kamber kazancıyla değişen kamber itkisi ve
      // yuvarlanma merkezi yüksekliği küçük bir "jacking" rijitliği ekler.
      // Ölçülen oran ön 0.989, arka 0.958 (arka h_rc ve kamber kazancı
      // daha büyük); kamber kazancı sıfırlanınca 0.994 / 0.970. Sınır %94–102.
      const r = (q1[i]! - q0[i]!) / expected;
      expect(r).toBeGreaterThan(0.94);
      expect(r).toBeLessThan(1.02);
    }
  });

  it('coilover (−20 mm): değiştirilen aks istenen kadar alçalır (±1 mm), diğer aks seri yükseklikte kalır', () => {
    const base = baseVehicle();
    const coil = part({
      id: 'coil-front', slot: 'suspension-front', category: 'suspension',
      effects: [{ kind: 'spring', axle: 'front', rate: est(45000, 'N/m'), rideHeightChange: est(-0.02, 'm') }],
    });
    const built = buildVehicle(base, [coil]).params;
    expect(built.corners[0]!.spring.rate).toBe(45000);
    const q0 = settle(base.params), q1 = settle(built);
    // q sıkışmadır: 20 mm alçalma → q ≈ +0.02. Aracın yunuslaması arka q'yu
    // biraz etkiler (aynı gövde); sınır 2 mm.
    expect(q1[0]! - q0[0]!).toBeCloseTo(0.02, 3);
    expect(q1[1]! - q0[1]!).toBeCloseTo(0.02, 3);
    expect(Math.abs(q1[2]! - q0[2]!)).toBeLessThan(0.002);
  });
});

describe('parça etkileri', () => {
  it('amortisör, viraj demiri, aero ve son çevrim fizik parametrelerine taşınır; modellenmemiş etki raporlanır', () => {
    const base = baseVehicle();
    const effects: Record<string, PartEffect> = {
      damper: { kind: 'damper', axle: 'rear', bumpSlow: est(4000, 'N*s/m'), bumpFast: est(1800, 'N*s/m'), reboundSlow: est(8000, 'N*s/m'), reboundFast: est(3600, 'N*s/m'), kneeSpeed: est(0.12, 'm/s') },
      arb: { kind: 'antiRollBar', axle: 'front', rate: est(40000, 'N/m') },
      wing: { kind: 'aeroElement', name: 'kanat', position: estV([-0.3, 0, 1.1], 'm'), dragArea: est(0.12, 'm^2'), downforceArea: est(1.0, 'm^2'), sideForceSlopeArea: est(0, 'm^2/rad') },
      fd: { kind: 'finalDrive', ratio: est(3.9, '1') },
    };
    const parts = [
      part({ id: 'damp', slot: 'suspension-rear', effects: [effects['damper']!] }),
      part({ id: 'arb', slot: 'suspension-front', effects: [effects['arb']!] }),
      part({ id: 'wing', slot: 'rear-wing', effects: [effects['wing']!, { kind: 'notModeled', description: 'kanat açısı ayarı' }] }),
      part({ id: 'diff', slot: 'differential', effects: [effects['fd']!] }),
    ];
    const { params, report } = buildVehicle(base, parts);
    expect(params.corners[2]!.damper.reboundSlow).toBe(8000);
    expect(params.corners[3]!.damper.kneeSpeed).toBe(0.12);
    expect(params.corners[0]!.damper).toEqual(base.params.corners[0]!.damper);
    expect(params.antiRollBars).toEqual({ front: 40000, rear: base.params.antiRollBars.rear });
    expect(params.aero.elements.length).toBe(base.params.aero.elements.length + 1);
    expect(params.drivetrain.rearAxle!.finalDriveRatio).toBe(3.9);
    expect(base.params.drivetrain.rearAxle!.finalDriveRatio).not.toBe(3.9); // temel araç değişmedi
    expect(report.notModeled).toEqual(['wing: kanat açısı ayarı']);
  });
});

describe('uyumluluk', () => {
  const base = baseVehicle();
  const a = part({ id: 'turbo-kit', slot: 'roll-cage', compatibility: { tags: ['forced-induction'], requires: ['fuel-upgrade'], conflicts: [] } });
  const fuel = part({ id: 'fuel', slot: 'seat-passenger', compatibility: { tags: ['fuel-upgrade'], requires: [], conflicts: [] } });
  const sc = part({ id: 'sc-kit', slot: 'rear-wing', compatibility: { tags: [], requires: [], conflicts: ['forced-induction'] } });

  const issuesOf = (parts: PartDefinition[]): string[] => {
    try { buildVehicle(base, parts); return []; } catch (e) { if (e instanceof IncompatibleBuildError) return e.issues.map((i) => i.message); throw e; }
  };

  it('gerektirdiği parça yoksa reddedilir, varsa kabul edilir', () => {
    expect(issuesOf([a]).join()).toContain('fuel-upgrade');
    expect(issuesOf([a, fuel])).toEqual([]);
  });

  it('çakışma iki yönde de yakalanır', () => {
    expect(issuesOf([a, fuel, sc]).length).toBe(1);
    expect(issuesOf([sc, a, fuel]).length).toBe(1);
  });

  it('yuva: araçta olmayan yuva ve dolu yuva reddedilir; aynı parça iki kez takılamaz', () => {
    expect(issuesOf([part({ id: 'x', slot: 'yok' })]).join()).toContain('yuvası yok');
    expect(issuesOf([part({ id: 'x', slot: 'roll-cage' }), part({ id: 'y', slot: 'roll-cage' })]).join()).toContain('zaten');
    expect(issuesOf([fuel, fuel]).join()).toContain('iki kez');
  });
});

describe('parça verisi doğrulaması', () => {
  it('kaynaksız çıplak sayı, notsuz tahmin ve negatif kütle yakalanır; geçerli parça temiz', () => {
    const ok = part({ id: 'ok', slot: 's', massAdded: [massEl('m', 5, [0, 0, 0])] });
    expect(validatePart(ok, new Set())).toEqual([]);
    const bare = { ...ok, massAdded: [{ ...massEl('m', 5, [0, 0, 0]), mass: 5 }] } as unknown as PartDefinition;
    expect(validatePart(bare, new Set()).some((i) => i.message.includes('çıplak'))).toBe(true);
    const noNote = { ...ok, massAdded: [{ ...massEl('m', 5, [0, 0, 0]), mass: { value: 5, unit: 'kg', provenance: 'estimated' } }] } as unknown as PartDefinition;
    expect(validatePart(noNote, new Set()).some((i) => i.message.includes('not'))).toBe(true);
    const neg = part({ id: 'n', slot: 's', massAdded: [massEl('m', -1, [0, 0, 0])] });
    expect(validatePart(neg, new Set()).some((i) => i.path.includes('mass'))).toBe(true);
  });
});
