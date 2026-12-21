/**
 * SENTETİK motor ve aktarma organı — gerçek bir aracın verisi DEĞİLDİR.
 *
 * Atmosferik 3.0 L 6 silindirli bir benzinli motor ve arkadan itişli bir
 * otomobil için makul büyüklük mertebelerinde seçilmiştir. Dyno aracını,
 * benchmark'ları ve tarayıcıdaki inceleme sayfasını, referans araç verisi
 * (BMW E46 M3, Aşama 5) gelene kadar çalıştırmak için vardır.
 * physics-core birim testleri kendi kopyasını kullanır (test/fixtures.ts):
 * physics-core başka pakete bağımlı olamaz.
 */
import { Table1D, type DrivetrainParams, type EngineParams } from '@ccs/physics-core';
import type { RoadLoad } from './acceleration.ts';

export const rpmToRad = (n: number): number => (n * 2 * Math.PI) / 60;
export const radToRpm = (w: number): number => (w * 60) / (2 * Math.PI);

export function syntheticEngine(): EngineParams {
  return {
    name: 'sentetik-3.0L-NA',
    displacement: 3.0e-3,
    cylinders: 6,
    stroke: 0.09,
    compressionRatio: 11,
    inertia: 0.15,
    volumetricEfficiency: new Table1D(
      [1000, 2000, 3000, 4000, 5000, 6000, 7000, 7500].map(rpmToRad),
      [0.8, 0.85, 0.9, 0.95, 0.97, 0.96, 0.93, 0.88],
    ),
    combustionEfficiencyFactor: 0.72,
    cycleGamma: 1.3,
    frictionMep: { c0: 0.6e5, c1: 0.04e5, c2: 0.002e5 },
    exhaustBackpressureCoefficient: 6.8e5,
    throttle: { maxArea: 0.006, dischargeCoefficient: 0.8, leakageArea: 2e-6, idleBypassMaxArea: 1.5e-4 },
    fuel: { lowerHeatingValue: 43e6, stoichiometricAfr: 14.7 },
    mixture: { partLoadLambda: 1, fullLoadLambda: 0.88, enrichmentStart: 0.85 },
    idle: { speed: rpmToRad(800), kp: 0.004, ki: 0.02 },
    revLimit: { speed: rpmToRad(7500), hysteresis: rpmToRad(200) },
    overrunFuelCut: { above: rpmToRad(1500), resumeBelow: rpmToRad(1100) },
    minCombustionSpeed: rpmToRad(150),
    starter: { torque: 120, cutoutSpeed: rpmToRad(600) },
  };
}

export function syntheticDrivetrain(): Omit<DrivetrainParams, 'engineInertia'> {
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
  };
}

export function syntheticRoadLoad(): RoadLoad {
  return { mass: 1500, wheelRadius: 0.32, dragArea: 0.66, rollingResistance: 0.013 };
}
