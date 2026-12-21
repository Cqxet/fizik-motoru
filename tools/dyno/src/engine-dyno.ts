/**
 * Motor dinamometresi.
 *
 * steadyDynoSweep: model denklemlerinin kararlı durum çözümü (sabit devirde
 * fren torku). Motor dinamometresindeki "kararlı durum" ölçümünün karşılığı.
 *
 * timeDomainDynoPoint: aynı ölçüm, ECU dahil zaman adımlı Engine sınıfıyla;
 * devir, ideal bir fren (absorber) ile sabit tutulur. İki yolun aynı sonucu
 * vermesi, Engine.update ile model fonksiyonlarının tutarlılığını sınar.
 */
import {
  Engine,
  steadyState,
  type AmbientConditions,
  type EngineInputs,
  type EngineParams,
} from '@ccs/physics-core';

export interface DynoPoint {
  readonly omega: number;
  /** Fren (krank) torku, N·m. */
  readonly torque: number;
  /** W */
  readonly power: number;
  /** Fren ortalama efektif basıncı, Pa. */
  readonly bmep: number;
  /** Özgül yakıt tüketimi, kg/J (güç ≤ 0 ise NaN). */
  readonly bsfc: number;
  readonly manifoldPressure: number;
  readonly airMassFlow: number;
  readonly fuelMassFlow: number;
  readonly lambda: number;
}

export function steadyDynoSweep(
  engine: EngineParams,
  ambient: AmbientConditions,
  omegas: readonly number[],
  throttle = 1,
): DynoPoint[] {
  return omegas.map((omega) => {
    const r = steadyState(engine, omega, throttle, ambient);
    return {
      omega,
      torque: r.brakeTorque,
      power: r.brakePower,
      bmep: (4 * Math.PI * r.brakeTorque) / engine.displacement,
      bsfc: r.brakePower > 0 ? r.fuelMassFlow / r.brakePower : Number.NaN,
      manifoldPressure: r.manifoldPressure,
      airMassFlow: r.airMassFlow,
      fuelMassFlow: r.fuelMassFlow,
      lambda: r.lambda,
    };
  });
}

/**
 * Sabit devirde, ECU dahil zaman adımlı fren torku. Devir sabit olduğundan
 * motor iç sürtünmesi tam kapasitede (hareket yönüne karşı) etkir.
 */
export function timeDomainDynoPoint(
  engine: EngineParams,
  ambient: AmbientConditions,
  omega: number,
  throttle: number,
  settleSeconds = 0.5,
  dt = 1 / 240,
): number {
  const e = new Engine(engine);
  const inputs: EngineInputs = { throttle, ignition: true, starter: false };
  let brake = 0;
  for (let i = 0; i < Math.max(1, Math.round(settleSeconds / dt)); i++) {
    const o = e.update(omega, inputs, ambient, dt);
    brake = o.driveTorque - Math.sign(omega) * o.frictionTorqueCapacity;
  }
  return brake;
}

export function peak(points: readonly DynoPoint[], key: 'torque' | 'power'): DynoPoint {
  let best = points[0];
  if (!best) throw new Error('boş ölçüm');
  for (const p of points) if (p[key] > best[key]) best = p;
  return best;
}
