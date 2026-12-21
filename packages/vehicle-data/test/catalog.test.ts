/**
 * Parça kataloğu ve ayar olanakları şeması (Aşama 8).
 */
import { describe, expect, it } from 'vitest';
import {
  E46_M3_CATALOG,
  E46_M3_SLOTS,
  axleAdjustabilityIssues,
  catalogSlots,
  damperIssues,
  damperScale,
  e46M3EuModel,
  rangeIssues,
  validatePart,
  type DamperAdjustSpec,
  type PartDefinition,
  type RangeSpec,
} from '../src/index.ts';
import { E46_M3_SOURCE_IDS } from '../src/vehicles/e46-m3-eu/sources.ts';

const est = (value: number, unit = '1') => ({ value, unit, provenance: 'estimated' as const, note: 'test' });
const range = (min: number, max: number, step: number): RangeSpec => ({ min: est(min), max: est(max), step: est(step) });
const damper = (clicks: number, nominal: number, min: number, max: number): DamperAdjustSpec => ({
  adjusts: 'rebound', clicks: est(clicks), nominalClick: est(nominal), minScale: est(min), maxScale: est(max),
});

describe('E46 M3 parça kataloğu', () => {
  it('her parça şemaya ve kaynak kurallarına uyar (çıplak sayı yok, bilinmeyen kaynak yok)', () => {
    for (const p of E46_M3_CATALOG) expect(validatePart(p, E46_M3_SOURCE_IDS), p.id).toEqual([]);
  });

  it('kimlikler benzersiz; her parçanın yuvası araçta var; her parçanın oyun fiyatı var', () => {
    expect(new Set(E46_M3_CATALOG.map((p) => p.id)).size).toBe(E46_M3_CATALOG.length);
    for (const s of catalogSlots(E46_M3_CATALOG)) expect(E46_M3_SLOTS as readonly string[]).toContain(s);
    for (const p of E46_M3_CATALOG) expect(p.game?.priceEur?.value, p.id).toBeGreaterThanOrEqual(0);
  });

  it('katalogdaki bütün sayılar tahmini (estimated): gerçek ürün verisi gibi sunulmuyor', () => {
    const provs = new Set<string>();
    const walk = (n: unknown): void => {
      if (typeof n !== 'object' || n === null) return;
      if ('provenance' in n) { provs.add((n as { provenance: string }).provenance); return; }
      Object.values(n).forEach(walk);
    };
    walk(E46_M3_CATALOG);
    expect([...provs]).toEqual(['estimated']);
  });

  it('delikli viraj demirinin kendi rijitliği delik konumlarından biri; ilk delik seri demirle aynı', () => {
    const model = e46M3EuModel();
    for (const axle of ['front', 'rear'] as const) {
      const p = E46_M3_CATALOG.find((x) => x.id === `arb-adjustable-${axle}`)!;
      const rates = p.adjustments![0]!.provides.antiRollBarRates!.value;
      expect(rates[0]).toBe(model.params.antiRollBars[axle]);
    }
  });

  it('validatePart yeni etki ve ayar alanlarındaki hataları yakalar', () => {
    const bad: PartDefinition = {
      schemaVersion: 1, id: 'x', name: 'x', category: 'drivetrain', slot: 'differential', massAdded: [], massRemoved: [],
      effects: [
        { kind: 'differential', preloadTorque: est(-1, 'N*m'), accelLocking: est(1.2), coastLocking: est(0.2) },
        // @ts-expect-error bilinmeyen hamur
        { kind: 'tireCompound', axle: 'rear', compound: 'yok' },
        { kind: 'antiRollBar', axle: 'front', rate: est(35000, 'N/m') },
      ],
      compatibility: { tags: [], requires: [], conflicts: [] },
      adjustments: [
        { axle: 'front', provides: { antiRollBarRates: { ...est(0, 'N/m'), value: [30000, 40000] }, camber: range(0, -0.05, 0.001) } },
        { axle: 'front', provides: { camber: range(-0.05, 0, 0.001) } },
      ],
    };
    const paths = validatePart(bad, new Set()).map((i) => i.path);
    expect(paths).toEqual(expect.arrayContaining([
      'effects[0].preloadTorque', 'effects[0].accelLocking', 'effects[1].compound',
      'adjustments[0].provides.antiRollBarRates', 'adjustments[0].provides.camber', 'adjustments[1]',
    ]));
  });
});

describe('ayar olanakları şeması', () => {
  it('aralık: max ≥ min, adım > 0, uçlar ızgaraya oturur', () => {
    expect(rangeIssues(range(0, 1, 0.1), 'r')).toEqual([]);
    expect(rangeIssues(range(1, 0, 0.1), 'r')).toHaveLength(1);
    expect(rangeIssues(range(0, 1, 0), 'r')).toHaveLength(1);
    expect(rangeIssues(range(0, 1, 0.3), 'r')).toHaveLength(1);
  });

  it('amortisör tık ölçeği: s(0) = minScale, s(nominal) = 1, s(N−1) = maxScale, aradaki tıklarda tekdüze artan', () => {
    const d = damper(16, 7, 0.6, 1.8);
    expect(damperIssues(d, 'd')).toEqual([]);
    expect(damperScale(d, 0)).toBeCloseTo(0.6, 12);
    expect(damperScale(d, 7)).toBe(1);
    expect(damperScale(d, 15)).toBeCloseTo(1.8, 12);
    for (let c = 1; c < 16; c++) expect(damperScale(d, c)).toBeGreaterThan(damperScale(d, c - 1));
    // Geometrik: ardışık tık oranı her yanda sabit.
    expect(damperScale(d, 2) / damperScale(d, 1)).toBeCloseTo(damperScale(d, 6) / damperScale(d, 5), 12);
    expect(damperIssues(damper(1, 0, 1, 1), 'd').length).toBeGreaterThan(0);
    expect(damperIssues(damper(8, 9, 0.5, 2), 'd').length).toBeGreaterThan(0);
    expect(damperIssues(damper(8, 3, 1.2, 2), 'd').length).toBeGreaterThan(0);
  });

  it('E46 seri ayar olanakları geçerli; seri hizalama ve basınç değerleri aralıkların içinde ve ızgarada', () => {
    const m = e46M3EuModel();
    const A = m.adjustability;
    expect(axleAdjustabilityIssues(A.front, 'front')).toEqual([]);
    expect(axleAdjustabilityIssues(A.rear, 'rear')).toEqual([]);
    expect(rangeIssues(A.tirePressure!, 'tire')).toEqual([]);
    // Seri araçta sürüş yüksekliği, ön kamber, amortisör ve viraj demiri ayarı yok.
    expect(A.front.rideHeight).toBeUndefined();
    expect(A.front.camber).toBeUndefined();
    expect(A.rear.damper).toBeUndefined();
    const onGrid = (r: RangeSpec, v: number) => {
      expect(v).toBeGreaterThanOrEqual(r.min.value - 1e-12);
      expect(v).toBeLessThanOrEqual(r.max.value + 1e-12);
      const k = (v - r.min.value) / r.step.value;
      expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-6);
    };
    onGrid(A.rear.camber!, m.params.corners[2].geometry.staticCamber);
    onGrid(A.rear.toe!, m.params.corners[2].geometry.staticToe);
    onGrid(A.front.toe!, m.params.corners[0].geometry.staticToe);
    onGrid(A.tirePressure!, m.params.tirePressures[0]);
  });
});
