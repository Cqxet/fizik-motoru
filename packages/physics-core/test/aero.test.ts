/**
 * Aerodinamik eleman ve rüzgâr birim testleri; lastik ısıl modeli.
 */
import { describe, expect, it } from 'vitest';
import { airDensity, elementForce, gripFactor, tireTemperatureStep, validateAero, windAt, COMPOUNDS, type AeroElement, type CompoundParams } from '../src/index.ts';
import { Vec3 } from '../src/index.ts';
import { testTire } from './fixtures.ts';

const el = (o: Partial<AeroElement> = {}): AeroElement => ({
  name: 'e', position: new Vec3(), dragArea: 0.7, downforceArea: 0.5, sideForceSlopeArea: 2, groundEffect: null, ...o,
});
const f = { x: 0, y: 0, z: 0 };

describe('aerodinamik eleman', () => {
  it('hava yoğunluğu ISA deniz seviyesinde 1.225 kg/m³', () => {
    expect(airDensity(101325, 288.15)).toBeCloseTo(1.225, 3);
  });

  it('düz akışta sürüklenme ½ρC_xA V², bastırma ½ρC_zA V² (aşağı)', () => {
    elementForce(el(), 1.2, 40, 0, 0, 0.1, f);
    expect(f.x).toBeCloseTo(-0.5 * 1.2 * 0.7 * 1600, 9);
    expect(f.z).toBeCloseTo(-0.5 * 1.2 * 0.5 * 1600, 9);
    expect(f.y).toBeCloseTo(0, 12);
  });

  it('sürüklenme bağıl hızın tersine; geri akışta bastırma yok', () => {
    elementForce(el(), 1.2, -10, 0, 0, 0.1, f);
    expect(f.x).toBeCloseTo(0.5 * 1.2 * 0.7 * 100, 9);
    expect(f.z).toBe(0);
  });

  it('yan rüzgâr: yan kuvvet hava akışı yönünde, β ile doğrusal (küçük β)', () => {
    // Araç +x 30 m/s, rüzgâr +y 3 m/s → bağıl a = (30, −3): kuvvet +y.
    elementForce(el({ dragArea: 0, downforceArea: 0 }), 1.2, 30, -3, 0, 0.1, f);
    const beta = Math.atan2(-3, 30);
    expect(f.y).toBeCloseTo(-0.5 * 1.2 * (900 + 9) * 2 * beta, 9);
    expect(f.y).toBeGreaterThan(0);
  });

  it('yer etkisi: alçaldıkça bastırma artar, [0, C_zA,maks] aralığında kalır', () => {
    const ge = el({ dragArea: 0, downforceArea: 0.8, groundEffect: { referenceHeight: 0.1, slope: -8, maxDownforceArea: 1.2 } });
    const fz = (h: number): number => { elementForce(ge, 1.2, 50, 0, 0, h, f); return -f.z / (0.5 * 1.2 * 2500); };
    expect(fz(0.1)).toBeCloseTo(0.8, 12);
    expect(fz(0.08)).toBeCloseTo(0.96, 12);
    expect(fz(0.0)).toBeCloseTo(1.2, 12);
    expect(fz(0.3)).toBeCloseTo(0, 12);
  });

  it('rüzgâr: esinti genliği ±%100 oranlı sınırda, ortalama sıfır sapmalı', () => {
    const w = { velocity: { x: 0, y: 10, z: 0 }, gustAmplitude: 0.3, gustFrequency: 0.5 };
    const o = { x: 0, y: 0, z: 0 };
    let sum = 0, mx = 0, mn = Infinity;
    const N = 20000;
    for (let i = 0; i < N; i++) { windAt(w, i * 0.01, o); sum += o.y; mx = Math.max(mx, o.y); mn = Math.min(mn, o.y); }
    expect(sum / N).toBeCloseTo(10, 1);
    expect(mx).toBeLessThanOrEqual(13 + 1e-9);
    expect(mn).toBeGreaterThanOrEqual(7 - 1e-9);
    expect(mx - mn).toBeGreaterThan(3);
  });

  it('doğrulama', () => {
    expect(() => validateAero({ elements: [el({ dragArea: -1 })] })).toThrow();
    expect(() => validateAero({ elements: [el({ groundEffect: { referenceHeight: 0, slope: -1, maxDownforceArea: 1 } })] })).toThrow();
  });
});

describe('lastik ısıl modeli', () => {
  it('tutuş penceresi: en iyi sıcaklıkta 1, ±genişlikte ve ötesinde soğuk/sıcak tabanı, aradaki tekdüze', () => {
    const w = COMPOUNDS.slick.temperature;
    expect(gripFactor(w, w.optimum)).toBe(1);
    expect(gripFactor(w, w.optimum - w.width)).toBeCloseTo(w.coldGrip, 12);
    expect(gripFactor(w, w.optimum - 3 * w.width)).toBeCloseTo(w.coldGrip, 12);
    expect(gripFactor(w, w.optimum + w.width)).toBeCloseTo(w.hotGrip, 12);
    let prev = 0;
    for (let T = w.optimum - w.width; T <= w.optimum; T += 1) { const g = gripFactor(w, T); expect(g).toBeGreaterThanOrEqual(prev); prev = g; }
  });

  it('soğuk (ortam 288 K) slick, soğuk sokak lastiğinden az tutar; sıcakken çok daha fazla', () => {
    const cold = (c: CompoundParams): number => c.mu * gripFactor(c.temperature, 288);
    const warm = (c: CompoundParams): number => c.mu * gripFactor(c.temperature, c.temperature.optimum);
    expect(cold(COMPOUNDS.slick)).toBeLessThan(cold(COMPOUNDS.street));
    expect(warm(COMPOUNDS.slick) / warm(COMPOUNDS.street)).toBeCloseTo(1.35, 9);
  });

  it('sabit güçte denge sıcaklığı T_hava + η·P / (h·A + G_yol) (±%0.5)', () => {
    const p = testTire().thermal;
    let T = 300;
    const P = 2000, v = 20;
    for (let i = 0; i < 600 * 240; i++) T = tireTemperatureStep(p, T, P, 0, v, 300, 300, true, 1 / 240);
    const h = p.convection.h0 + p.convection.h1 * Math.pow(v, 0.8);
    const expected = 300 + (p.slipHeatFraction * P) / (h * p.convection.area + p.roadConductance);
    expect(Math.abs((T - 300) / (expected - 300) - 1)).toBeLessThan(0.005);
  });
});
