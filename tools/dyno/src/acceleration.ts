/**
 * Kaymasız hızlanma koşusu — LASTİK MODELİ OLMADAN bir test düzeneği.
 *
 * Kabuller (Aşama 3–5'te gerçek lastik, süspansiyon ve aerodinamik bunların
 * yerini alacak; o zamana kadar bu sonuçlar bir aracın performansı olarak
 * sunulamaz):
 *  - Tahrikli tekerlekler kaymaz: araç hızı v = ω_tekerlek · r.
 *  - Aracın öteleme ataleti, tahrikli tekerleklere eşdeğer dönme ataleti
 *    olarak eklenir: her birine m·r²/2. Tahriksiz tekerleklerin ataleti
 *    de aynı yolla eklenir (aynı hızda dönerler).
 *  - Yol yükü: F = ½ρ·CdA·v² + C_rr·m·g, tahrikli tekerleklere eşit bölünür.
 *  - Ağırlık aktarımı, çekiş sınırı ve patinaj yok: kalkış, debriyaj
 *    kapasitesi ve motor torkuyla sınırlıdır.
 */
import {
  ISA_SEA_LEVEL,
  Powertrain,
  STANDARD_GRAVITY,
  airDensity,
  type AmbientConditions,
  type DriverControls,
  type DrivetrainParams,
  type EngineParams,
} from '@ccs/physics-core';

export interface RoadLoad {
  /** kg */
  readonly mass: number;
  /** m */
  readonly wheelRadius: number;
  /** Cd·A, m² */
  readonly dragArea: number;
  /** Yuvarlanma direnci katsayısı. */
  readonly rollingResistance: number;
}

export interface LaunchStrategy {
  /** Kalkışta tutulan motor hızı, rad/s. */
  readonly launchSpeed: number;
  /** Debriyajın bırakılma süresi, s. */
  readonly clutchRelease: number;
  /** Vites büyütme hızı, rad/s. */
  readonly shiftSpeed: number;
  /** Vites değiştirme süresi (debriyaj basılı, gaz kapalı), s. */
  readonly shiftTime: number;
}

export interface AccelerationSample {
  readonly t: number;
  /** m/s */
  readonly speed: number;
  /** m */
  readonly distance: number;
  /** rad/s */
  readonly engineSpeed: number;
  readonly gear: number;
  /** Debriyajın ilettiği tork, N·m. */
  readonly clutchTorque: number;
}

export interface AccelerationResult {
  readonly samples: AccelerationSample[];
  /** 100 km/h'ye ulaşma süresi (ulaşılmadıysa NaN), s. */
  readonly timeTo100: number;
  /** 402.336 m (çeyrek mil) süresi (ulaşılmadıysa NaN), s. */
  readonly quarterMileTime: number;
  readonly fuelUsed: number;
}

export function noSlipPowertrain(
  engine: EngineParams,
  drivetrain: Omit<DrivetrainParams, 'engineInertia'>,
  load: RoadLoad,
): { powertrain: Powertrain; driven: number[] } {
  const driven = drivetrain.layout === 'RWD' ? [2, 3] : drivetrain.layout === 'FWD' ? [0, 1] : [0, 1, 2, 3];
  const undriven = [0, 1, 2, 3].filter((w) => !driven.includes(w));
  const undrivenInertia = undriven.reduce((s, w) => s + drivetrain.wheelInertia[w]!, 0);
  const extra = (load.mass * load.wheelRadius ** 2 + undrivenInertia) / driven.length;
  const wi = drivetrain.wheelInertia.map((j, w) => (driven.includes(w) ? j + extra : j)) as unknown as DrivetrainParams['wheelInertia'];
  return { powertrain: new Powertrain(engine, { ...drivetrain, wheelInertia: wi }), driven };
}

/** Yol yükü kuvveti, N (hareket yönüne karşı pozitif). */
export function roadLoadForce(load: RoadLoad, speed: number, ambient: AmbientConditions): number {
  const rho = airDensity(ambient.pressure, ambient.temperature);
  return 0.5 * rho * load.dragArea * speed * Math.abs(speed) + (speed !== 0 ? Math.sign(speed) : 0) * load.rollingResistance * load.mass * STANDARD_GRAVITY;
}

export function accelerationRun(
  engine: EngineParams,
  drivetrain: Omit<DrivetrainParams, 'engineInertia'>,
  load: RoadLoad,
  strategy: LaunchStrategy,
  opts: { ambient?: AmbientConditions; duration?: number; dt?: number; sampleEvery?: number } = {},
): AccelerationResult {
  const ambient = opts.ambient ?? ISA_SEA_LEVEL;
  const dt = opts.dt ?? 1 / 240;
  const duration = opts.duration ?? 30;
  const sampleEvery = opts.sampleEvery ?? 12;
  const { powertrain: pt, driven } = noSlipPowertrain(engine, drivetrain, load);
  const d = pt.drivetrain;
  const top = d.gearCount;
  const r = load.wheelRadius;
  const wheelTorques = new Float64Array(4);

  // Aşama 0: debriyaj basılı, motor kalkış devrine getirilir.
  d.engineSpeed = strategy.launchSpeed;
  d.inputShaftSpeed = 0;

  let gear = 1;
  let phase: 'launch' | 'drive' | 'shift' = 'launch';
  let phaseT = 0;
  let shifted = false;
  let distance = 0;
  let timeTo100 = Number.NaN, quarter = Number.NaN;
  const samples: AccelerationSample[] = [];

  const steps = Math.round(duration / dt);
  for (let i = 0; i < steps; i++) {
    const t = i * dt;
    let throttle = 1, clutch = 0;
    if (phase === 'launch') {
      const f = Math.min(phaseT / strategy.clutchRelease, 1);
      clutch = 0.85 - 0.7 * f;
      // Kalkış devrini korumaya çalışan basit oransal gaz (sürücü modeli).
      throttle = Math.min(Math.max(1 + 0.02 * (strategy.launchSpeed - d.engineSpeed), 0), 1);
      if (f >= 1) { phase = 'drive'; phaseT = 0; }
    } else if (phase === 'drive') {
      if (d.engineSpeed >= strategy.shiftSpeed && gear < top) { phase = 'shift'; phaseT = 0; shifted = false; }
    }
    if (phase === 'shift') {
      throttle = 0;
      clutch = 1;
      if (phaseT >= 0.5 * strategy.shiftTime && !shifted) { gear++; shifted = true; }
      if (phaseT >= strategy.shiftTime) { phase = 'drive'; phaseT = 0; clutch = 0; throttle = 1; }
    }

    const v = d.wheelSpeeds[driven[0]!]! * r;
    const perWheel = (-roadLoadForce(load, v, ambient) * r) / driven.length;
    wheelTorques.fill(0);
    for (const w of driven) wheelTorques[w] = perWheel;

    const ctl: DriverControls = { throttle, clutch, gear, ignition: true, starter: false };
    pt.step(dt, ctl, wheelTorques, ambient);
    phaseT += dt;

    const v1 = d.wheelSpeeds[driven[0]!]! * r;
    distance += 0.5 * (v + v1) * dt;
    if (Number.isNaN(timeTo100) && v1 >= 100 / 3.6) timeTo100 = t + dt;
    if (Number.isNaN(quarter) && distance >= 402.336) quarter = t + dt;
    if (i % sampleEvery === 0) {
      samples.push({ t: t + dt, speed: v1, distance, engineSpeed: d.engineSpeed, gear: d.gear, clutchTorque: d.clutchTorque });
    }
  }
  return { samples, timeTo100, quarterMileTime: quarter, fuelUsed: pt.engine.fuelUsed };
}
