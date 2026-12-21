import { describe, expect, it } from 'vitest';
import { summarizeProvenance, validateProvenance } from '../src/index.ts';
import { E46_M3_EU_SPECS } from '../src/vehicles/e46-m3-eu/specs.ts';
import { E46_M3_SOURCE_IDS, E46_M3_SOURCES } from '../src/vehicles/e46-m3-eu/sources.ts';

describe('E46 M3 (AB) teknik verisi', () => {
  it('her sayı kaynaklı; bilinmeyen kaynak ve çıplak sayı yok', () => {
    expect(validateProvenance(E46_M3_EU_SPECS, E46_M3_SOURCE_IDS, { allowBareNumbersAt: new Set(['schemaVersion']) })).toEqual([]);
  });

  it('kaynak kimlikleri benzersiz ve her kaynağın adresi var', () => {
    expect(new Set(E46_M3_SOURCES.map((s) => s.id)).size).toBe(E46_M3_SOURCES.length);
    for (const s of E46_M3_SOURCES) expect(s.url).toMatch(/^https:\/\//);
  });

  it('birim dönüşümleri orijinal değerlerle tutarlı; hacim = π/4·çap²·strok·6 (±%0.1)', () => {
    const e = E46_M3_EU_SPECS.engine;
    const v = (Math.PI / 4) * e.bore.value ** 2 * e.stroke.value * 6;
    expect(Math.abs(v / e.displacement.value - 1)).toBeLessThan(1e-3);
    // AB ve ABD kaynakları iz genişliğinde 1 mm içinde uyuşuyor.
    expect(Math.abs(E46_M3_EU_SPECS.dimensions.trackFront.value - 59.4 * 0.0254)).toBeLessThan(0.002);
    expect(Math.abs(E46_M3_EU_SPECS.dimensions.trackRear.value - 60.0 * 0.0254)).toBeLessThan(0.002);
    // Güç = tork·ω tutarlılığı: tepe güçteki tork, tepe torktan küçük olmalı.
    const P = E46_M3_EU_SPECS.engine;
    expect(P.maxPower.value / P.maxPowerSpeed.value).toBeLessThan(P.maxTorque.value);
    expect(P.maxPower.value / P.maxPowerSpeed.value).toBeCloseTo(304.6, 0);
    // DIN = AB − 75 kg; izin verilen aks yükleri toplamı azami ağırlığın üstünde.
    const m = E46_M3_EU_SPECS.masses;
    expect(m.unladenEU.value - m.unladenDIN.value).toBe(75);
    expect(m.permittedAxleLoadFront.value + m.permittedAxleLoadRear.value).toBeGreaterThan(m.grossVehicleMassDIN.value);
  });

  it('veri durumu raporlanabilir (ölçülmüş/kalibre/tahmini sayımı)', () => {
    const s = summarizeProvenance(E46_M3_EU_SPECS);
    expect(s.total).toBeGreaterThan(40);
    expect(s.measured).toBe(s.total);
  });
});
