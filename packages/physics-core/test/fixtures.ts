/**
 * Birim testleri için SENTETİK motor ve aktarma organı.
 *
 * Bu değerler hiçbir gerçek motorun veya aracın verisi değildir. Büyüklük
 * mertebeleri atmosferik 3.0 L, 6 silindirli bir benzinli motor ve arkadan
 * itişli bir otomobil için makul olacak şekilde seçilmiştir. Amaç
 * denklemleri ve çözücüyü sınamaktır, bir aracın performansını değil.
 */
import { Table1D, type DrivetrainParams, type EngineParams } from '../src/index.ts';

export const rpm = (n: number): number => (n * 2 * Math.PI) / 60;

export function testEngine(overrides: Partial<EngineParams> = {}): EngineParams {
  return {
    name: 'sentetik-3.0L-NA',
    displacement: 3.0e-3,
    cylinders: 6,
    stroke: 0.09,
    compressionRatio: 11,
    inertia: 0.15,
    volumetricEfficiency: new Table1D(
      [1000, 2000, 3000, 4000, 5000, 6000, 7000, 7500].map(rpm),
      [0.8, 0.85, 0.9, 0.95, 0.97, 0.96, 0.93, 0.88],
    ),
    combustionEfficiencyFactor: 0.72,
    cycleGamma: 1.3,
    frictionMep: { c0: 0.6e5, c1: 0.04e5, c2: 0.002e5 },
    exhaustBackpressureCoefficient: 6.8e5,
    throttle: { maxArea: 0.006, dischargeCoefficient: 0.8, leakageArea: 2e-6, idleBypassMaxArea: 1.5e-4 },
    fuel: { lowerHeatingValue: 43e6, stoichiometricAfr: 14.7 },
    mixture: { partLoadLambda: 1, fullLoadLambda: 0.88, enrichmentStart: 0.85 },
    idle: { speed: rpm(800), kp: 0.004, ki: 0.02 },
    revLimit: { speed: rpm(7500), hysteresis: rpm(200) },
    overrunFuelCut: { above: rpm(1500), resumeBelow: rpm(1100) },
    minCombustionSpeed: rpm(150),
    starter: { torque: 120, cutoutSpeed: rpm(600) },
    ...overrides,
  };
}

export function testDrivetrain(overrides: Partial<DrivetrainParams> = {}): Omit<DrivetrainParams, 'engineInertia'> {
  return {
    layout: 'RWD',
    clutch: { maxTorque: 450, engagedBelow: 0.15, disengagedAbove: 0.85 },
    gearbox: {
      ratios: [3.6, 2.2, 1.5, 1.15, 0.95, 0.8],
      reverseRatio: -3.4,
      efficiency: 0.97,
      inputInertia: 0.02,
      outputInertia: 0.03,
      dragTorque: 1.0,
      viscousDrag: 0.002,
    },
    rearAxle: { finalDriveRatio: 3.6, finalDriveEfficiency: 0.97, carrierInertia: 0.05, differential: { type: 'open' } },
    wheelInertia: [1.2, 1.2, 1.2, 1.2],
    ...overrides,
  };
}
