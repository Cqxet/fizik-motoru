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
    expect(E46_M3_EU_SPECS.chassis.trackFront.value).toBeCloseTo(1.50876, 5);
  });

  it('veri durumu raporlanabilir (ölçülmüş/kalibre/tahmini sayımı)', () => {
    const s = summarizeProvenance(E46_M3_EU_SPECS);
    expect(s.total).toBeGreaterThan(15);
    expect(s.measured).toBe(s.total);
  });
});
