/**
 * Sürüş disiplinlerinin değerlendirme ölçütleri (Aşama 8).
 *
 * Her ölçüt test pistindeki (tools/dyno proving-ground) bir deneyden gelir;
 * uydurma bir "puan" yoktur. Ölçütler kurulumları birbiriyle karşılaştırmak
 * içindir; mutlak değerler modelin tahmini parametrelerine bağlıdır (Aşama 6
 * raporu).
 *
 *  - Drag: kalkıştan 402 m (çeyrek mil) süresi ve çıkış hızı, 0–100 km/h.
 *  - Pist: 30.48 m yarıçaplı skidpad'de yanal ivme, 100–0 km/h fren
 *    mesafesi, 0–200 km/h. Tur zamanı YOK: pist ve sürücü modeli gerekir.
 *  - Drift: skidpad sınırında ön − arka aks kayma açısı farkı (denge) ve
 *    yanal ivme. Fark küçüldükçe (veya negatife döndükçe) araç sınırda
 *    arkadan kaymaya yatkınlaşır. Bu bir drift puanı değil, denge göstergesi.
 *  - Sokak: 0–100, 100–0, skidpad.
 */
import type { VehicleParams } from '@ccs/physics-core';
import { accelerationTest, brakingTest, defaultShiftStrategy, skidpadTest } from '@ccs/dyno';
import type { DisciplineId } from '@ccs/tuning-system';

export interface Metric {
  readonly key: string;
  readonly label: string;
  readonly value: number | null;
  readonly unit: string;
  /** Hangi yön daha iyi; 'info' karşılaştırma yönü olmayan gösterge. */
  readonly better: 'lower' | 'higher' | 'info';
  readonly decimals: number;
}

export interface DisciplineResult {
  readonly discipline: DisciplineId;
  readonly metrics: readonly Metric[];
}

const G = 9.80665;
const RPM = (2 * Math.PI) / 60;
export const QUARTER_MILE = 402.336;
export const SKIDPAD_RADIUS = 30.48;

/** Hızlanma deneyi kalkış stratejisi: Aşama 6 doğrulamasıyla aynı (TCS açık). */
function launchStrategy(p: VehicleParams) {
  const redline = p.engine.revLimit.speed;
  return { ...defaultShiftStrategy(Number.isFinite(redline) ? redline : 8000 * RPM), tcs: p.tcs !== null };
}

function acceleration(p: VehicleParams, kmh: number[], distances: number[]) {
  return accelerationTest(p, launchStrategy(p), kmh, 40, { distances });
}

function skidpad(p: VehicleParams): Metric[] {
  const s = skidpadTest(p, SKIDPAD_RADIUS);
  const ok = s.lateralAcceleration > 0;
  return [
    { key: 'skidpad', label: `Skidpad (R ${SKIDPAD_RADIUS} m)`, value: ok ? s.lateralAcceleration / G : null, unit: 'g', better: 'higher', decimals: 3 },
    { key: 'balance', label: 'Sınırda denge (ön − arka kayma açısı)', value: ok ? (s.frontSlipAngle - s.rearSlipAngle) * 180 / Math.PI : null, unit: '°', better: 'info', decimals: 2 },
  ];
}

export function evaluateDiscipline(id: DisciplineId, p: VehicleParams): DisciplineResult {
  const metrics: Metric[] = [];
  switch (id) {
    case 'drag': {
      const a = acceleration(p, [100], [QUARTER_MILE]);
      const q = a.distanceMarks[QUARTER_MILE] ?? null;
      metrics.push(
        { key: 'quarter', label: '402 m (çeyrek mil)', value: q?.time ?? null, unit: 's', better: 'lower', decimals: 2 },
        { key: 'trap', label: '402 m çıkış hızı', value: q ? q.speed * 3.6 : null, unit: 'km/h', better: 'higher', decimals: 1 },
        { key: 'zeroTo100', label: '0–100 km/h', value: a.times[100] ?? null, unit: 's', better: 'lower', decimals: 2 },
      );
      break;
    }
    case 'track': {
      metrics.push(...skidpad(p).filter((m) => m.key === 'skidpad'));
      metrics.push({ key: 'brake100', label: '100–0 km/h fren', value: brakingTest(p, 100).distance, unit: 'm', better: 'lower', decimals: 1 });
      const a = acceleration(p, [200], []);
      metrics.push({ key: 'zeroTo200', label: '0–200 km/h', value: a.times[200] ?? null, unit: 's', better: 'lower', decimals: 2 });
      break;
    }
    case 'drift':
      metrics.push(...skidpad(p).reverse());
      break;
    case 'street': {
      const a = acceleration(p, [100], []);
      metrics.push({ key: 'zeroTo100', label: '0–100 km/h', value: a.times[100] ?? null, unit: 's', better: 'lower', decimals: 2 });
      metrics.push({ key: 'brake100', label: '100–0 km/h fren', value: brakingTest(p, 100).distance, unit: 'm', better: 'lower', decimals: 1 });
      metrics.push(...skidpad(p).filter((m) => m.key === 'skidpad'));
      break;
    }
  }
  return { discipline: id, metrics };
}

/** İki sonucu ölçüt ölçüt karşılaştırır: iyileşme +, kötüleşme − (bağıl). */
export function compareResults(before: DisciplineResult, after: DisciplineResult): { key: string; change: number | null; improved: boolean | null }[] {
  return after.metrics.map((m) => {
    const b = before.metrics.find((x) => x.key === m.key);
    if (!b || b.value === null || m.value === null) return { key: m.key, change: null, improved: null };
    const change = m.value - b.value;
    if (m.better === 'info') return { key: m.key, change, improved: null };
    return { key: m.key, change, improved: m.better === 'lower' ? change < 0 : change > 0 };
  });
}
