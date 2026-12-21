/**
 * Üç düğümlü lastik ısıl modeli ve iç hava basıncı (Aşama 9). Parametreler
 * E46 tahminleriyle aynı mertebede ve sentetiktir.
 */
import { describe, expect, it } from 'vitest';
import { layeredTirePressure, layeredTireStep, validateTireThermal, type LayeredTireState, type TireThermalParams } from '../src/index.ts';

const P: TireThermalParams = {
  heatCapacity: 6000, slipHeatFraction: 0.5, rollingHeatFraction: 1,
  convection: { h0: 10, h1: 6, area: 0.5 }, roadConductance: 20,
  layered: {
    surfaceHeatCapacity: 1000, carcassHeatCapacity: 4800, gasHeatCapacity: 90,
    surfaceCarcassConductance: 40, carcassGasConductance: 7, gasRimConductance: 6,
    sidewallConductance: { g0: 3, g1: 2 }, pressureReferenceTemperature: 333.15,
  },
};
const L = P.layered!;
const AIR = 293.15;

function run(s: LayeredTireState, slip: number, roll: number, v: number, seconds: number, dt = 1 / 240): void {
  for (let i = 0; i < Math.round(seconds / dt); i++) layeredTireStep(P, s, slip, roll, v, AIR, AIR, true, dt);
}

describe('üç düğümlü lastik ısıl modeli', () => {
  it('parametre denetimi', () => {
    expect(() => validateTireThermal(P)).not.toThrow();
    expect(() => validateTireThermal({ ...P, layered: { ...L, gasHeatCapacity: 0 } })).toThrow();
    expect(() => validateTireThermal({ ...P, layered: { ...L, carcassGasConductance: -1 } })).toThrow();
  });

  it('enerji korunur: depolanan ısı değişimi = giren − çıkan (her adım)', () => {
    const s = { surface: 330, carcass: 320, gas: 310 };
    const heat = { in: 0, out: 0 };
    const dt = 1 / 240;
    for (let i = 0; i < 5000; i++) {
      const E0 = L.surfaceHeatCapacity * s.surface + L.carcassHeatCapacity * s.carcass + L.gasHeatCapacity * s.gas;
      layeredTireStep(P, s, 3000 * Math.abs(Math.sin(i / 300)), 400, 25, AIR, 310, i % 7 !== 0, dt, heat);
      const E1 = L.surfaceHeatCapacity * s.surface + L.carcassHeatCapacity * s.carcass + L.gasHeatCapacity * s.gas;
      expect(Math.abs((E1 - E0) / dt - (heat.in - heat.out))).toBeLessThan(1e-6 * Math.max(1, heat.in));
    }
  });

  it('basınç ideal gaz yasasıyla: P = P_ayar·T_hava / T_ref', () => {
    expect(layeredTirePressure(L, 240e3, L.pressureReferenceTemperature)).toBeCloseTo(240e3, 9);
    expect(layeredTirePressure(L, 240e3, 363.15)).toBeCloseTo(240e3 * 363.15 / 333.15, 9);
  });

  it('kayma ısısı sırtta oluşur: sırt karkastan, karkas iç havadan sıcak; sırt çok daha hızlı ısınır', () => {
    const s = { surface: AIR, carcass: AIR, gas: AIR };
    run(s, 4000, 0, 20, 5);
    const dS = s.surface - AIR, dC = s.carcass - AIR;
    expect(dS).toBeGreaterThan(5 * dC);
    run(s, 4000, 0, 20, 1200);
    expect(s.surface).toBeGreaterThan(s.carcass);
    expect(s.carcass).toBeGreaterThan(s.gas);
    expect(s.gas).toBeGreaterThan(AIR);
  });

  it('yalnız yuvarlanma kaybında (düz yol) en sıcak düğüm karkas', () => {
    const s = { surface: AIR, carcass: AIR, gas: AIR };
    run(s, 0, 600, 30, 3600);
    expect(s.carcass).toBeGreaterThan(s.surface);
    expect(s.carcass).toBeGreaterThan(s.gas);
  });
});
