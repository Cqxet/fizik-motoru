/**
 * Disiplin ölçütleri ve hazır ayarların etkisi (Aşama 8). Ölçütler test
 * pistindeki deneylerden gelir; burada YÖN sınanır (hazır ayar, kendi
 * disiplininin ölçütünü iyileştiriyor mu). Büyüklükler Aşama 8 raporunda.
 */
import { describe, expect, it } from 'vitest';
import type { VehicleParams } from '@ccs/physics-core';
import { E46_M3_CATALOG, e46M3EuModel } from '@ccs/vehicle-data';
import { applySetup, buildVehicle, disciplinePreset, type BaseVehicle } from '@ccs/tuning-system';
import { QUARTER_MILE, compareResults, evaluateDiscipline } from '../src/garage/disciplines.ts';

const model = e46M3EuModel();
const base: BaseVehicle = { id: model.id, params: model.params, massElements: model.massElements, slots: model.slots, adjustability: model.adjustability };
const cat = new Map(E46_M3_CATALOG.map((p) => [p.id, p]));
const FULL = ['coilover-street-front', 'coilover-street-rear', 'camber-plates-front', 'arb-adjustable-front', 'arb-adjustable-rear'];

describe('disiplin ölçütleri', () => {
  const stock = buildVehicle(base, []);
  const full = buildVehicle(base, FULL.map((id) => cat.get(id)!));

  it('drag ölçütleri tutarlı: 402 m süresi 0–100\'den uzun, çıkış hızı ortalama hızdan büyük', () => {
    const r = evaluateDiscipline('drag', stock.params);
    const q = r.metrics.find((m) => m.key === 'quarter')!.value!;
    const trap = r.metrics.find((m) => m.key === 'trap')!.value!;
    const t100 = r.metrics.find((m) => m.key === 'zeroTo100')!.value!;
    expect(q).toBeGreaterThan(t100);
    expect(trap / 3.6).toBeGreaterThan(QUARTER_MILE / q);
    // Aşama 6 anlık görüntüsüyle aynı kalkış: 0–100 5.39 s.
    expect(t100).toBeCloseTo(5.39, 1);
  }, 30_000);

  it('compareResults: düşük-iyi ölçütte azalma iyileşmedir; bilgi ölçütünde yön yok', () => {
    const a = { discipline: 'drift' as const, metrics: [
      { key: 'skidpad', label: '', value: 0.8, unit: 'g', better: 'higher' as const, decimals: 3 },
      { key: 'balance', label: '', value: 5, unit: '°', better: 'info' as const, decimals: 2 },
    ] };
    const b = { ...a, metrics: [{ ...a.metrics[0]!, value: 0.9 }, { ...a.metrics[1]!, value: 3 }] };
    expect(compareResults(a, b)).toEqual([
      { key: 'skidpad', change: expect.closeTo(0.1, 12), improved: true },
      { key: 'balance', change: -2, improved: null },
    ]);
  });

  it('drag hazır ayarı 402 m süresini kısaltır (seri araç)', () => {
    const before = evaluateDiscipline('drag', stock.params).metrics.find((m) => m.key === 'quarter')!.value!;
    const after = evaluateDiscipline('drag', applySetup(stock, disciplinePreset('drag', stock).setup)).metrics.find((m) => m.key === 'quarter')!.value!;
    expect(before).toBeGreaterThan(13);
    expect(after).toBeLessThan(before);
  }, 30_000);

  // Aşama 9: üç düğümlü lastik ısısıyla seri araçta (yalnız arka kamber,
  // basınç ve toe ayarlanabilir) etki, uzun skidpad koşusunda ön lastiklerin
  // ısınmasının etkisinden küçük kalıyor (denge 4.99° → 5.18°); bu yüzden
  // yön sınaması tam donanımda yapılır. Bkz. Aşama 9 raporu.
  it('drift hazır ayarı sınırdaki dengeyi arkadan kaymaya doğru kaydırır (tam donanım)', () => {
    const bal = (p: VehicleParams) => evaluateDiscipline('drift', p).metrics.find((m) => m.key === 'balance')!.value!;
    const before = bal(full.params), after = bal(applySetup(full, disciplinePreset('drift', full).setup));
    expect(after).toBeLessThan(before - 0.5);
  }, 60_000);

  it('pist hazır ayarı skidpad yanal ivmesini artırır (tam donanım)', () => {
    const g = (p: VehicleParams) => evaluateDiscipline('drift', p).metrics.find((m) => m.key === 'skidpad')!.value!;
    expect(g(applySetup(full, disciplinePreset('track', full).setup))).toBeGreaterThan(g(full.params) + 0.01);
  }, 60_000);
});
