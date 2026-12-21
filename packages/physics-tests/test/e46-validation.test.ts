/**
 * Aşama 6 — E46 M3 (AB) gerçekçilik testleri: programlanmış sürücüyle
 * (tools/dyno proving-ground) ölçülen performansın kaynaklı hedef
 * aralıklarla karşılaştırılması (MASTER_PROMPT §11, R9).
 *
 * Hedefler TESTTEN ÖNCE ve kaynağıyla tanımlandı (aşağıdaki TARGETS).
 * Aralık genişlikleri: üretici/dergi ölçümleri insan sürücü ve belgelenmemiş
 * koşullarla (sıcaklık, zemin, yakıt, sürücü kütlesi) yapılır; aynı aracın
 * dergi ölçümleri birbirinden ±%3–5 farklıdır. Kalibrasyonda HEDEF olarak
 * kullanılan iki ölçüm (80–120 km/h ve 60–0 mph) burada döngüsel olduğundan
 * dar toleransla yalnızca "kalibrasyon korunuyor mu" diye sınanır; bağımsız
 * doğrulama hedefleri 0–100, 0–60 mph, 1000 m ve skidpad'dir.
 *
 * Koşullar: düz kuru asfalt, ISA deniz seviyesi, sürücü kütlesi YOK (DIN
 * boş ağırlık 1495 kg), DSC/TCS açık (kalkış), elektronik hız sınırlayıcı
 * modellenmedi.
 */
import { describe, expect, it } from 'vitest';
import { ISA_SEA_LEVEL, airDensity, steadyState } from '@ccs/physics-core';
import { accelerationTest, brakingTest, defaultShiftStrategy, elasticityTest, skidpadTest, topSpeedTest } from '@ccs/dyno';
import { E46_M3_EU_SPECS, e46M3EuModel } from '@ccs/vehicle-data';

const RPM = (2 * Math.PI) / 60;
const G = 9.80665;
const MPH60 = 60 * 1.609344;
const model = e46M3EuModel();
const p = model.params;
const strategy = { ...defaultShiftStrategy(8000 * RPM), tcs: true };

/** Hedefler: [alt, üst] ve kaynak. */
const TARGETS = {
  accel0to100: { range: [4.9, 5.6], source: 'BMW AG 5.2 s (bmwag-2005-m3-coupe-td); ±%7: koşullar ve sürücü belgelenmemiş' },
  accel0to60mph: { range: [5.0, 5.6], source: 'Edmunds 5.3 s (edmunds-2008-m3-lt, ABD aracı)' },
  standingKm: { range: [23.7, 24.7], source: 'BMW AG 24.2 s; ±0.5 s' },
  elasticity80to120: { range: [5.15, 5.45], source: 'BMW AG 5.3 s; KALİBRASYON HEDEFİ (±%3)' },
  braking60to0: { range: [32.8, 34.8], source: 'Edmunds 111 ft = 33.83 m; KALİBRASYON HEDEFİ (±%3)' },
  skidpad: { range: [0.84, 0.90], source: 'Edmunds 0.87 g; çap belirtilmemiş, 61 m (200 ft) varsayıldı' },
} as const;

const within = (v: number, [lo, hi]: readonly [number, number]): void => { expect(v).toBeGreaterThanOrEqual(lo); expect(v).toBeLessThanOrEqual(hi); };

describe('E46 M3 performans doğrulaması (kaynaklı aralıklar)', () => {
  const acc = accelerationTest(p, strategy, [MPH60, 100, 200]);

  it(`0–100 km/h: ${TARGETS.accel0to100.source}`, () => within(acc.times[100]!, TARGETS.accel0to100.range));
  it(`0–60 mph: ${TARGETS.accel0to60mph.source}`, () => within(acc.times[MPH60]!, TARGETS.accel0to60mph.range));
  it(`kalkıştan 1000 m: ${TARGETS.standingKm.source}`, () => within(acc.standingKm!, TARGETS.standingKm.range));
  it(`4. viteste 80–120 km/h: ${TARGETS.elasticity80to120.source}`, () => within(elasticityTest(p, 4, 80, 120)!, TARGETS.elasticity80to120.range));
  it(`60–0 mph fren: ${TARGETS.braking60to0.source}`, () => within(brakingTest(p, MPH60).distance, TARGETS.braking60to0.range));
  it(`skidpad (R = 30.48 m): ${TARGETS.skidpad.source}`, () => within(skidpadTest(p, 30.48).lateralAcceleration / G, TARGETS.skidpad.range), 60_000);

  it('en yüksek hız (sınırlayıcısız): BMW\'nin 250 km/h elektronik sınırının üstünde; güç dengesi ±%6', () => {
    const v = topSpeedTest(p, 6, 200, { speedLimiter: false });
    expect(v * 3.6).toBeGreaterThan(E46_M3_EU_SPECS.performance.topSpeedLimited.value * 3.6);
    // Denge: tekerlekteki güç = aero + yuvarlanma direnci gücü.
    const rho = airDensity(ISA_SEA_LEVEL.pressure, ISA_SEA_LEVEL.temperature);
    const cxA = p.aero.elements.reduce((s, e) => s + e.dragArea, 0);
    const fr = p.tires[0].rollingResistance;
    const rr = (fr.QSY1 + fr.QSY3 * v / fr.referenceSpeed) * p.massProperties.mass * G;
    const Presist = 0.5 * rho * cxA * v ** 3 + rr * v;
    const R = 0.5 * (p.tires[2].mf.UNLOADED_RADIUS + p.tires[0].mf.UNLOADED_RADIUS) - 0.004;
    const omegaE = (v / R) * p.drivetrain.gearbox.ratios[5]! * p.drivetrain.rearAxle!.finalDriveRatio;
    const Peng = steadyState(p.engine, omegaE, 1, ISA_SEA_LEVEL).brakeTorque * omegaE;
    const eff = p.drivetrain.gearbox.efficiency * p.drivetrain.rearAxle!.finalDriveEfficiency;
    expect(Math.abs((Peng * eff) / Presist - 1)).toBeLessThan(0.06);
  }, 60_000);

  it('en yüksek hız (sınırlayıcı açık, Aşama 9): BMW\'nin 250 km/h sınırı ±%1', () => {
    const v = topSpeedTest(p, 6, 200);
    expect(Math.abs(v / E46_M3_EU_SPECS.performance.topSpeedLimited.value - 1)).toBeLessThan(0.01);
  }, 60_000);

  it('fizik frekansından bağımsızlık: 0–100 ve 1000 m, 240 ile 480 Hz arasında ±%2', () => {
    const a480 = accelerationTest(p, strategy, [100], 40, { hz: 480 });
    expect(Math.abs(a480.times[100]! / acc.times[100]! - 1)).toBeLessThan(0.02);
    expect(Math.abs(a480.standingKm! / acc.standingKm! - 1)).toBeLessThan(0.02);
  }, 60_000);
});

/**
 * Regresyon: Aşama 6 sonundaki değerler (240 Hz). Model veya çözücü
 * değişirse bu testler farkı görünür kılar; bilerek yapılan değişiklikte
 * değerler gerekçesiyle güncellenir.
 */
describe('E46 M3 regresyon (Aşama 6 değerleri, ±%1.5)', () => {
  // skidpadG Aşama 9'da 0.877 → 0.860: üç düğümlü lastik ısıl modelinde ince
  // sırt yüzeyi uzun skidpad koşusunda (önden kayan araçta ön lastikler)
  // tek düğümlü modelden hızlı ısınıp en iyi sıcaklığı aşıyor. Kaynaklı hedef
  // aralığı (Edmunds 0.87 g, [0.84, 0.90]) içinde kalıyor.
  const SNAPSHOT = { accel0to100: 5.39, accel0to200: 17.14, standingKm: 24.05, braking100to0: 36.20, topSpeedKmh: 281.2, skidpadG: 0.860 };
  const near = (v: number, ref: number): void => expect(Math.abs(v / ref - 1)).toBeLessThan(0.015);
  it('hızlanma, fren, en yüksek hız, skidpad', () => {
    const a = accelerationTest(p, strategy, [100, 200]);
    near(a.times[100]!, SNAPSHOT.accel0to100);
    near(a.times[200]!, SNAPSHOT.accel0to200);
    near(a.standingKm!, SNAPSHOT.standingKm);
    near(brakingTest(p, 100).distance, SNAPSHOT.braking100to0);
    near(topSpeedTest(p, 6, 200, { speedLimiter: false }) * 3.6, SNAPSHOT.topSpeedKmh);
    near(skidpadTest(p, 30.48).lateralAcceleration / G, SNAPSHOT.skidpadG);
  }, 120_000);
});
