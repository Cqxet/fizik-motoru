/**
 * SENTETİK motor, aktarma organı, lastik ve araç — gerçek bir aracın verisi DEĞİLDİR.
 *
 * Atmosferik 3.0 L 6 silindirli bir benzinli motor ve arkadan itişli bir
 * otomobil için makul büyüklük mertebelerinde seçilmiştir. Dyno aracını,
 * benchmark'ları ve tarayıcıdaki inceleme sayfasını, referans araç verisi
 * (BMW E46 M3, Aşama 5) gelene kadar çalıştırmak için vardır.
 * physics-core birim testleri kendi kopyasını kullanır (test/fixtures.ts):
 * physics-core başka pakete bağımlı olamaz.
 */
import {
  COMPOUNDS,
  Mat3,
  Table1D,
  Vec3,
  staticPreloads,
  type CornerParams,
  type DrivetrainParams,
  type EngineParams,
  type MagicFormulaCoefficients,
  type TireParams,
  type VehicleParams,
  type BrakeSystemParams,
  type AeroParams,
  type AbsParams,
  type TcsParams,
} from '@ccs/physics-core';

/**
 * Sentetik fren sistemi: 1500 kg sınıfı sokak aracı mertebesinde (tandem ana
 * silindir, vakum servosu, önde yüzer tek pistonlu kaliper + havalandırmalı
 * disk, arkada oran valfi). Gerçek bir aracın verisi DEĞİLDİR; büyüklükler
 * 1 g frenlemenin pedalın ≈ %30'unda, ön aksın önce kilitleneceği biçimde
 * seçildi. Balata μ(T): sokak balatası mertebesi, ≈ 500 °C üstünde fade.
 */
export function syntheticBrakes(): BrakeSystemParams {
  const padFriction = new Table1D([293, 373, 573, 773, 873, 973], [0.36, 0.4, 0.42, 0.38, 0.3, 0.22]);
  return {
    maxPedalForce: 500,
    pedalRatio: 4,
    booster: { gain: 4, maxOutputForce: 9000 },
    masterCylinder: { kind: 'tandem', diameter: 0.0238 },
    proportioningValve: { kneePressure: 4e6, slope: 0.4 },
    lineTimeConstant: 0.03,
    front: {
      pistonDiameter: 0.057, pistonsPerSide: 1, discOuterDiameter: 0.325, padHeight: 0.05, padFriction,
      discMass: 9, discSpecificHeat: 460, discCoolingArea: 0.15, convection: { h0: 15, h1: 10 }, emissivity: 0.55,
      padThickness: 0.012, padWearRate: 5e-11,
    },
    rear: {
      pistonDiameter: 0.042, pistonsPerSide: 1, discOuterDiameter: 0.328, padHeight: 0.045, padFriction,
      discMass: 7, discSpecificHeat: 460, discCoolingArea: 0.12, convection: { h0: 15, h1: 8 }, emissivity: 0.55,
      padThickness: 0.01, padWearRate: 5e-11,
    },
    handbrakeMaxTorque: 700,
  };
}

/**
 * Sentetik aerodinamik: C_xA = 0.66 m² (yol yükü modeliyle aynı), ön ve
 * arkada küçük kaldırma (sokak sedanı), yan kuvvet basınç merkezi kütle
 * merkezinin biraz önünde. Gerçek veri DEĞİLDİR.
 */
export function syntheticAero(L: number): AeroParams {
  return {
    elements: [
      { name: 'gövde', position: new Vec3(0.6 * L, 0, 0.55), dragArea: 0.66, downforceArea: 0, sideForceSlopeArea: 1.6, groundEffect: null },
      { name: 'ön kaldırma', position: new Vec3(L, 0, 0.3), dragArea: 0, downforceArea: -0.05, sideForceSlopeArea: 0, groundEffect: null },
      { name: 'arka kaldırma', position: new Vec3(0, 0, 0.3), dragArea: 0, downforceArea: -0.04, sideForceSlopeArea: 0, groundEffect: null },
    ],
  };
}

/** Sentetik ABS ve TCS ayarları (tahmini, tipik büyüklükler). */
export const SYNTHETIC_ABS: AbsParams = {
  sampleRate: 120, slipUpper: 0.15, slipLower: 0.08, wheelDecelThreshold: 60,
  dumpRate: 300e6, buildRate: 40e6, buildRateFast: 200e6, rebuildFraction: 0.7,
  referenceDecelLimit: 14, referenceAccelLimit: 3, minSpeed: 2,
};
export const SYNTHETIC_TCS: TcsParams = {
  sampleRate: 120, targetSlip: 0.1, kp: 3, ki: 10, brakeGain: 30e6, maxBrakePressure: 4e6, minReferenceSpeed: 2,
};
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

/** Sentetik MF 6.1 alt kümesi: 225/45R17 mertebesinde bir sokak lastiği. */
export const syntheticTireMf: MagicFormulaCoefficients = {
  FNOMIN: 4000, UNLOADED_RADIUS: 0.316, NOMPRES: 220e3,
  PCX1: 1.6, PDX1: 1.15, PDX2: -0.08, PEX1: 0.3, PEX2: 0.1, PKX1: 22, PKX2: 0, PKX3: 0.2,
  PPX1: -0.2, PPX3: -0.1,
  PCY1: 1.35, PDY1: 1.05, PDY2: -0.1, PDY3: 1.0, PEY1: -0.4, PEY2: -0.2, PEY3: 0.1,
  PKY1: 18, PKY2: 1.8, PKY4: 2, PKY6: 0.9, PVY3: 0.05,
  PPY1: -0.3, PPY3: -0.1,
  QBZ1: 10, QCZ1: 1.2, QDZ1: 0.09, QDZ8: 0.1, QEZ1: -1.5, QBZ10: 0.5,
  RBX1: 12, RBX2: 10, RCX1: 1.0, RBY1: 10, RBY2: 8, RCY1: 1.0,
};

export function syntheticTire(): TireParams {
  return {
    name: 'sentetik-225-45R17',
    mf: syntheticTireMf,
    verticalStiffness: 250e3,
    verticalStiffnessPressureFactor: 0.7,
    verticalDamping: 200,
    longitudinalCarcassStiffness: 450e3,
    lateralCarcassStiffness: 160e3,
    carcassPressureFactor: 0.4,
    longitudinalCarcassDamping: 1500,
    lateralCarcassDamping: 2500,
    carcassDampingFadeSpeed: 3,
    rollingResistance: { QSY1: 0.011, QSY3: 0.0015, referenceSpeed: 16.7 },
    thermal: {
      heatCapacity: 6000,
      slipHeatFraction: 0.5,
      rollingHeatFraction: 1,
      convection: { h0: 10, h1: 6, area: 0.5 },
      roadConductance: 20,
    },
  };
}

/**
 * Sentetik araç: ≈1500 kg, arkadan itişli, %52 ön ağırlık. Referans
 * çerçevesi: orijin arka aks merkezinin altında zeminde, x ileri.
 */
export function syntheticVehicle(): VehicleParams {
  const L = 2.7, tf = 0.75, tr = 0.755, hz = 0.3;
  const deg = Math.PI / 180;
  const mp = { mass: 1500, centerOfMass: new Vec3(0.52 * L, 0, 0.5), inertia: Mat3.fromRows([550, 0, 0], [0, 2300, 0], [0, 0, 2500]) };
  const stops = { bumpStop: { gap: 0.06, rate: 100e3, progressiveRate: 2e6 }, droopStop: { travel: 0.09, rate: 200e3 } };
  const front = (name: string, y: number): CornerParams => ({
    name,
    geometry: {
      hubPosition: new Vec3(L, y, hz), rollCenterHeight: 0.05, antiPitchAngle: 0.05,
      staticCamber: -1.5 * deg, camberGain: -0.6, staticToe: 0, bumpSteer: 0, caster: 6 * deg, kingpinInclination: 12 * deg,
    },
    unsprungMass: 40, spinInertia: 1.1,
    spring: { rate: 32000, motionRatio: 0.95, preload: 0 },
    damper: { bumpSlow: 2100, bumpFast: 1000, reboundSlow: 4200, reboundFast: 2000, kneeSpeed: 0.1, motionRatio: 0.95 },
    ...stops,
    steered: true,
  });
  const rear = (name: string, y: number): CornerParams => ({
    name,
    geometry: {
      hubPosition: new Vec3(0, y, hz), rollCenterHeight: 0.1, antiPitchAngle: -0.08,
      staticCamber: -1.8 * deg, camberGain: -0.8, staticToe: 0.1 * deg, bumpSteer: 0, caster: 0, kingpinInclination: 0,
    },
    unsprungMass: 45, spinInertia: 1.2,
    spring: { rate: 50000, motionRatio: 0.75, preload: 0 },
    damper: { bumpSlow: 3400, bumpFast: 1700, reboundSlow: 6800, reboundFast: 3400, kneeSpeed: 0.1, motionRatio: 0.75 },
    ...stops,
    steered: false,
  });
  const corners = [front('FL', tf), front('FR', -tf), rear('RL', tr), rear('RR', -tr)] as const;
  const pre = staticPreloads(mp, corners);
  const withPreload = corners.map((c, i) => ({ ...c, spring: { ...c.spring, preload: pre[i]! } })) as unknown as VehicleParams['corners'];
  const { wheelInertia: _w, ...dt } = syntheticDrivetrain();
  const tire = syntheticTire();
  return {
    name: 'sentetik-sedan',
    massProperties: mp,
    corners: withPreload,
    tires: [tire, tire, tire, tire],
    compounds: [COMPOUNDS.street, COMPOUNDS.street, COMPOUNDS.street, COMPOUNDS.street],
    tirePressures: [220e3, 220e3, 220e3, 220e3],
    antiRollBars: { front: 25000, rear: 12000 },
    steering: { ratio: 15, ackermann: 0.6, maxSteeringWheelAngle: 8 },
    engine: syntheticEngine(),
    drivetrain: dt,
    engineAxis: new Vec3(1, 0, 0),
    brakes: syntheticBrakes(),
    aero: syntheticAero(L),
    abs: SYNTHETIC_ABS,
    tcs: SYNTHETIC_TCS,
  };
}
