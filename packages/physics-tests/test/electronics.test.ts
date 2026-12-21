/**
 * Aşama 9: ileri elektronik sistemler — ESC (yalpa denetimi) ve hız
 * sınırlayıcı.
 *
 * ESC doğrulaması FMVSS 126'nın (ABD federal ESC standardı, 49 CFR 571.126)
 * sinüs + bekleme manevrasıyla yapılır; ölçütler testten önce standarttan
 * alındı:
 *   - direksiyon bitişinden 1.00 s sonra yalpa hızı ≤ tepe yalpa hızının %35'i,
 *   - 1.75 s sonra ≤ %20'si,
 *   - A ≥ 5·A₀ genliklerde başlangıçtan 1.07 s sonra yanal yer değiştirme ≥ 1.83 m.
 * A₀: yavaş artan direksiyon testinde 0.3 g veren simit açısı. Genlikler
 * 1.5·A₀'dan başlayıp en büyüğü max(6.5·A₀, 270°) olacak biçimde.
 * Standart, filtreleme ve sürücü robotu ayrıntılarını içerir; burada
 * yalpa hızı filtresizdir ve sürücü programlıdır (sadeleştirme).
 */
import { describe, expect, it } from 'vitest';
import { Esc, SURFACES, SpeedLimiter, type EscParams } from '@ccs/physics-core';
import { e46M3EuModel } from '@ccs/vehicle-data';
import { sineWithDwellTest, slowlyIncreasingSteerTest } from '@ccs/dyno';

const DEG = Math.PI / 180;
const p = e46M3EuModel().params;

describe('ESC denetleyicisi (birim)', () => {
  const params: EscParams = { ...p.esc!, sampleRate: 1000 };
  const wheels = (v: number, r = 0.33) => ({ w: [v / r, v / r, v / r, v / r], r: [r, r, r, r] });
  const RWD = [false, false, true, true];

  it('referans yalpa hızı tek iz modeli: r = v·δ/(L·(1 + v²/v_ch²)), a_maks/v ile sınırlı', () => {
    const esc = new Esc(params);
    const { w, r } = wheels(20);
    esc.step(0.001, { yawRate: 0, roadWheelAngle: 0.01, wheelbase: 2.731 }, w, r, RWD);
    expect(esc.referenceYawRate).toBeCloseTo((20 * 0.01) / (2.731 * (1 + (20 / params.characteristicSpeed) ** 2)), 12);
    esc.step(0.001, { yawRate: 0, roadWheelAngle: 0.2, wheelbase: 2.731 }, w, r, RWD);
    expect(esc.referenceYawRate).toBeCloseTo(params.maxLateralAcceleration / 20, 12);
  });

  it('aşırı dönme (sola virajda fazla yalpa) → sağ ön; sağa virajda → sol ön; gaz kesilir', () => {
    const esc = new Esc(params);
    const { w, r } = wheels(20);
    esc.step(0.001, { yawRate: 0.6, roadWheelAngle: 0.02, wheelbase: 2.731 }, w, r, RWD);
    expect(Array.from(esc.brakeRequest).map((x) => x > 0)).toEqual([false, true, false, false]);
    expect(esc.throttleFactor).toBeLessThan(1);
    esc.step(0.001, { yawRate: -0.6, roadWheelAngle: -0.02, wheelbase: 2.731 }, w, r, RWD);
    expect(Array.from(esc.brakeRequest).map((x) => x > 0)).toEqual([true, false, false, false]);
    // Direksiyon düz, araç dönmeye devam ediyor (geri savrulma): aynı kural.
    esc.step(0.001, { yawRate: 0.5, roadWheelAngle: 0, wheelbase: 2.731 }, w, r, RWD);
    expect(esc.brakeRequest[1]).toBeGreaterThan(0);
  });

  it('az dönme → iç arka, ancak hata understeerDelay boyunca sürerse; ölü bant ve en düşük hız', () => {
    const esc = new Esc(params);
    const { w, r } = wheels(20);
    const inp = { yawRate: 0.05, roadWheelAngle: 0.04, wheelbase: 2.731 };
    esc.step(0.001, inp, w, r, RWD);
    expect(esc.brakeRequest.every((x) => x === 0)).toBe(true); // gecikme dolmadı
    for (let i = 0; i < 300; i++) esc.step(0.001, inp, w, r, RWD);
    expect(Array.from(esc.brakeRequest).map((x) => x > 0)).toEqual([false, false, true, false]);
    // Ölü bant içinde müdahale yok.
    const rRef = esc.referenceYawRate;
    esc.step(0.001, { ...inp, yawRate: rRef + 0.5 * params.deadband }, w, r, RWD);
    expect(esc.brakeRequest.every((x) => x === 0)).toBe(true);
    // En düşük hızın altında devre dışı.
    const slow = wheels(params.minSpeed * 0.5);
    esc.step(0.001, { yawRate: 1, roadWheelAngle: 0, wheelbase: 2.731 }, slow.w, slow.r, RWD);
    expect(esc.brakeRequest.every((x) => x === 0)).toBe(true);
    expect(esc.throttleFactor).toBe(1);
  });
});

describe('hız sınırlayıcı (birim)', () => {
  it('bandın altında gaza dokunmaz; sınırın üstünde gazı keser; integral anti-windup', () => {
    const lim = new SpeedLimiter({ maxSpeed: 50, kp: 0.3, ki: 0.2, band: 3, sampleRate: 1000 });
    const step = (v: number) => lim.step(0.001, [v / 0.33, v / 0.33, v / 0.33, v / 0.33], [0.33, 0.33, 0.33, 0.33], [false, false, true, true]);
    step(46);
    expect(lim.throttleFactor).toBe(1);
    step(51);
    expect(lim.throttleFactor).toBeCloseTo(1 - 0.3 - 0.2 * 0.001, 9);
    for (let i = 0; i < 100_000; i++) step(60);
    expect(lim.throttleFactor).toBe(0);
    // Koşullu integral: gaz tamamen kesikken integral büyümedi; sınırın hemen
    // altına inince gaz 0.5 s içinde büyük ölçüde geri gelir.
    let n = 0;
    for (; n < 500 && lim.throttleFactor < 0.9; n++) step(49.9);
    expect(lim.throttleFactor).toBeGreaterThan(0.9);
  });
});

describe('E46 M3 ESC: FMVSS 126 sinüs + bekleme', () => {
  for (const [name, surface] of [['kuru asfalt', SURFACES.dryAsphalt], ['ıslak asfalt', SURFACES.wetAsphalt]] as const) {
    it(`${name}: ESC açıkken bütün genliklerde ve iki yönde kararlılık ölçütleri geçer; ESC kapalıyken en az bir genlikte geçmez`, () => {
      const A0 = slowlyIncreasingSteerTest(p, { surface }).steeringAt03g;
      expect(A0 / DEG).toBeGreaterThan(10);
      expect(A0 / DEG).toBeLessThan(40);
      const amps = [1.5, 2.5, 3.5, 4.5, 5.0, 5.5, 6.0, 6.5].map((k) => k * A0);
      amps.push(Math.max(6.5 * A0, 270 * DEG));
      const failures: string[] = [];
      for (const dir of [1, -1] as const) {
        for (const a of amps) {
          const r = sineWithDwellTest(p, a, dir, { surface });
          if (!r.passesStability) failures.push(`${(a / DEG).toFixed(0)}° yön ${dir}: ${r.yawRatio1000.toFixed(2)} / ${r.yawRatio1750.toFixed(2)}`);
          if (a >= 5 * A0 - 1e-9 && !(r.lateralDisplacement >= 1.83)) failures.push(`${(a / DEG).toFixed(0)}° yön ${dir}: yer değiştirme ${r.lateralDisplacement.toFixed(2)} m`);
        }
      }
      expect(failures).toEqual([]);
      const off = amps.map((a) => sineWithDwellTest(p, a, 1, { surface, esc: false }));
      expect(off.some((r) => !r.passesStability)).toBe(true);
    }, 120_000);
  }
});
