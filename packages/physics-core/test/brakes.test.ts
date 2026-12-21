/**
 * Fren sistemi birim testleri: hidrolik zincir, gecikme, tork, ısıl denge,
 * fade ve aşınma. Beklenen değerler kapalı biçimli bağıntılardan.
 */
import { describe, expect, it } from 'vitest';
import { BrakeSystem, Table1D, effectiveRadius, pistonArea, torquePerPressure, validateBrakes, type BrakeSystemParams } from '../src/index.ts';
import { testBrakes } from './fixtures.ts';

const area = (d: number): number => (Math.PI * d * d) / 4;

describe('hidrolik zincir', () => {
  it('tandem ana silindir: P = F_pedal·oran·kazanç / A; ön ve arka aynı basınç (oran valfi dizinin altında)', () => {
    const p = testBrakes();
    const b = new BrakeSystem(p, 293);
    const out = { front: 0, rear: 0 };
    b.circuitPressures(0.2, out);
    const expected = (0.2 * 500 * 4 * 4) / area(0.0238); // 1600 N / A ≈ 3.6 MPa < diz 4 MPa
    expect(out.front).toBeCloseTo(expected, 3);
    expect(out.rear).toBeCloseTo(expected, 3);
  });

  it('oran valfi: diz basıncının üstünde arka basınç P_diz + e·(P − P_diz)', () => {
    const b = new BrakeSystem(testBrakes(), 293);
    const out = { front: 0, rear: 0 };
    b.circuitPressures(0.5, out);
    const P = (0.5 * 8000) / area(0.0238);
    expect(out.front).toBeCloseTo(P, 3);
    expect(out.rear).toBeCloseTo(4e6 + 0.4 * (P - 4e6), 3);
  });

  it('servo doyması: çıkış kuvveti doyma değerinde kesilir', () => {
    const p: BrakeSystemParams = { ...testBrakes(), booster: { gain: 6, maxOutputForce: 9000 }, proportioningValve: null };
    const out = { front: 0, rear: 0 };
    new BrakeSystem(p, 293).circuitPressures(1, out); // 500·4·6 = 12000 N > 9000
    expect(out.front).toBeCloseTo(9000 / area(0.0238), 3);
  });

  it('çift ana silindir + denge çubuğu: P_ön = f·F/A_ön, P_arka = (1−f)·F/A_arka', () => {
    const p: BrakeSystemParams = {
      ...testBrakes(), proportioningValve: null,
      masterCylinder: { kind: 'dual', frontDiameter: 0.019, rearDiameter: 0.022, balanceBar: 0.6 },
    };
    const out = { front: 0, rear: 0 };
    new BrakeSystem(p, 293).circuitPressures(0.5, out);
    expect(out.front).toBeCloseTo((0.6 * 4000) / area(0.019), 3);
    expect(out.rear).toBeCloseTo((0.4 * 4000) / area(0.022), 3);
  });

  it('hat gecikmesi: basamak pedalda sürücü basıncı t = τ anında kararlı değerin 1 − e⁻¹ katı (dt’den bağımsız, kesin üstel)', () => {
    for (const dt of [1 / 240, 1 / 960]) {
      const b = new BrakeSystem(testBrakes(), 293);
      const P = (0.2 * 8000) / area(0.0238);
      const n = Math.round(0.03 / dt);
      for (let i = 0; i < n; i++) b.updateDriver(0.2, dt);
      expect(b.driverPressure[0]! / P).toBeCloseTo(1 - Math.exp(-(n * dt) / 0.03), 10);
    }
  });

  it('kaliper torku T = 2·μ(T_disk)·P·A_piston·r_etkin; el freni yalnızca arkaya eklenir', () => {
    const p = testBrakes();
    const b = new BrakeSystem(p, 293);
    b.updatePressure([3e6, 3e6, 3e6, 3e6], 0.5);
    const P = b.pressure[0]!;
    const Tf = 2 * 0.36 * P * area(0.057) * (0.325 / 2 - 0.05 / 2);
    expect(b.torqueCapacity[0]).toBeCloseTo(Tf, 6);
    expect(torquePerPressure(p.front, 0.36) * P).toBeCloseTo(Tf, 6);
    const Tr = 2 * 0.36 * P * area(0.042) * (0.328 / 2 - 0.045 / 2);
    expect(b.torqueCapacity[2]).toBeCloseTo(Tr + 0.5 * 700, 6);
    expect(pistonArea(p.front)).toBeCloseTo(area(0.057), 12);
    expect(effectiveRadius(p.rear)).toBeCloseTo(0.1415, 12);
  });
});

describe('ısıl model, fade, aşınma', () => {
  const adiabatic = (): BrakeSystemParams => {
    const p = testBrakes();
    const cool = { convection: { h0: 0, h1: 0 }, emissivity: 0 };
    return { ...p, front: { ...p.front, ...cool }, rear: { ...p.rear, ...cool } };
  };

  it('soğumasız disk: ΔT = E / (m·c) (enerji korunumu)', () => {
    const b = new BrakeSystem(adiabatic(), 300);
    const P = [50e3, 50e3, 20e3, 20e3];
    for (let i = 0; i < 240; i++) b.updateThermal(P, 20, 300, 1 / 240);
    expect(b.discTemperature[0]! - 300).toBeCloseTo(50e3 / (9 * 460), 9);
    expect(b.discTemperature[2]! - 300).toBeCloseTo(20e3 / (7 * 460), 9);
    expect(b.energy[0]).toBeCloseTo(50e3, 6);
  });

  it('yalnız taşınımla soğuma üsteldir: τ = m·c / (h·A) (±%1)', () => {
    const p = testBrakes();
    const params: BrakeSystemParams = { ...p, front: { ...p.front, emissivity: 0 }, rear: { ...p.rear, emissivity: 0 } };
    const b = new BrakeSystem(params, 600);
    const v = 25, Ta = 300;
    const h = 15 + 10 * Math.pow(v, 0.8);
    const tau = (9 * 460) / (h * 0.15);
    const dt = 1 / 240, t = 60;
    for (let i = 0; i < t / dt; i++) b.updateThermal([0, 0, 0, 0], v, Ta, dt);
    const expected = Ta + 300 * Math.exp(-t / tau);
    expect(Math.abs((b.discTemperature[0]! - Ta) / (expected - Ta) - 1)).toBeLessThan(0.01);
  });

  it('ışınım yüksek sıcaklıkta baskın: 900 K’de soğuma hızı taşınımlı-ışınımsız durumdan büyük', () => {
    const p = testBrakes();
    const withRad = new BrakeSystem(p, 900);
    const noRad = new BrakeSystem({ ...p, front: { ...p.front, emissivity: 0 }, rear: { ...p.rear, emissivity: 0 } }, 900);
    withRad.updateThermal([0, 0, 0, 0], 0, 300, 0.01);
    noRad.updateThermal([0, 0, 0, 0], 0, 300, 0.01);
    const radW = 0.55 * 5.670374419e-8 * 0.15 * (900 ** 4 - 300 ** 4);
    expect((noRad.discTemperature[0]! - withRad.discTemperature[0]!) * 9 * 460 / 0.01).toBeCloseTo(radW, 3);
  });

  it('fade: sıcak diskte aynı basınçta tork μ(T) oranında düşer', () => {
    const cold = new BrakeSystem(testBrakes(), 500), hot = new BrakeSystem(testBrakes(), 950);
    cold.updatePressure([4e6, 4e6, 4e6, 4e6], 0);
    hot.updatePressure([4e6, 4e6, 4e6, 4e6], 0);
    const mu = new Table1D([293, 373, 573, 773, 873, 973], [0.36, 0.4, 0.42, 0.38, 0.3, 0.22]);
    expect(hot.torqueCapacity[0]! / cold.torqueCapacity[0]!).toBeCloseTo(mu.evaluate(950) / mu.evaluate(500), 9);
    expect(hot.torqueCapacity[0]! / cold.torqueCapacity[0]!).toBeLessThan(0.7);
  });

  it('balata aşınması enerjiyle orantılı; balata bitince fren torku sıfır', () => {
    const p = testBrakes();
    const b = new BrakeSystem({ ...p, front: { ...p.front, padWearRate: 1e-8 } }, 300);
    b.updateThermal([100e3, 0, 0, 0], 0, 300, 1);
    expect(b.padThickness[0]).toBeCloseTo(0.012 - 1e-8 * 100e3, 12);
    for (let i = 0; i < 20; i++) b.updateThermal([100e3, 0, 0, 0], 0, 300, 1);
    expect(b.padThickness[0]).toBe(0);
    b.updatePressure([5e6, 5e6, 5e6, 5e6], 0);
    expect(b.torqueCapacity[0]).toBe(0);
    expect(b.torqueCapacity[1]).toBeGreaterThan(0);
  });

  it('doğrulama geçersiz parametreleri reddeder', () => {
    const p = testBrakes();
    expect(() => validateBrakes({ ...p, lineTimeConstant: 0 })).toThrow();
    expect(() => validateBrakes({ ...p, masterCylinder: { kind: 'dual', frontDiameter: 0.02, rearDiameter: 0.02, balanceBar: 1.2 } })).toThrow();
    expect(() => validateBrakes({ ...p, front: { ...p.front, padHeight: 0.4 } })).toThrow();
    expect(() => validateBrakes({ ...p, proportioningValve: { kneePressure: 1e6, slope: 1.5 } })).toThrow();
    expect(() => validateBrakes(p)).not.toThrow();
  });
});
