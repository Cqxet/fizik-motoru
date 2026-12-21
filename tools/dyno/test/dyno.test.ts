import { describe, expect, it } from 'vitest';
import { FlatGround, ISA_SEA_LEVEL, SURFACES, Vehicle, World, steadyState } from '@ccs/physics-core';
import {
  syntheticVehicle,
  accelerationRun,
  noSlipPowertrain,
  peak,
  roadLoadForce,
  rpmToRad,
  steadyDynoSweep,
  syntheticDrivetrain,
  syntheticEngine,
  syntheticRoadLoad,
  timeDomainDynoPoint,
} from '../src/index.ts';

const engine = syntheticEngine();
const AMB = ISA_SEA_LEVEL;

describe('motor dinamometresi', () => {
  it('zaman adımlı Engine (ECU dahil) kararlı durum çözümüyle aynı torku verir', () => {
    for (const n of [1500, 3000, 4500, 6000, 7000]) {
      for (const th of [0.2, 0.5, 1]) {
        const steady = steadyState(engine, rpmToRad(n), th, AMB).brakeTorque;
        const td = timeDomainDynoPoint(engine, AMB, rpmToRad(n), th);
        expect(Math.abs(td - steady)).toBeLessThan(1e-9 * Math.max(1, Math.abs(steady)));
      }
    }
  });

  it('güç = tork · ω ve tepe noktaları ızgaradaki en büyük değerlerdir', () => {
    const pts = steadyDynoSweep(engine, AMB, [2000, 4000, 6000, 7000].map(rpmToRad));
    for (const p of pts) expect(p.power).toBeCloseTo(p.torque * p.omega, 9);
    expect(peak(pts, 'torque').omega).toBe(rpmToRad(4000));
    expect(peak(pts, 'power').omega).toBe(rpmToRad(7000));
  });
});

describe('kaymasız hızlanma koşusu', () => {
  const strategy = { launchSpeed: rpmToRad(3500), clutchRelease: 0.6, shiftSpeed: rpmToRad(7200), shiftTime: 0.25 };

  it('vitesler sırayla büyür, 100 km/h ve çeyrek mile ulaşılır, motor devir sınırını aşmaz', () => {
    const r = accelerationRun(engine, syntheticDrivetrain(), syntheticRoadLoad(), strategy, { duration: 25 });
    expect(Number.isFinite(r.timeTo100)).toBe(true);
    expect(Number.isFinite(r.quarterMileTime)).toBe(true);
    let lastGear = 1;
    for (const s of r.samples) {
      if (s.gear !== 0) {
        expect(s.gear).toBeGreaterThanOrEqual(lastGear);
        lastGear = s.gear;
      }
      expect(s.engineSpeed).toBeLessThan(rpmToRad(7600));
    }
    expect(lastGear).toBeGreaterThanOrEqual(4);
  });

  it('zaman adımından bağımsızlık: 240 Hz ve 960 Hz’de 0–100 süresi %1 içinde', () => {
    const a = accelerationRun(engine, syntheticDrivetrain(), syntheticRoadLoad(), strategy, { duration: 12, dt: 1 / 240 });
    const b = accelerationRun(engine, syntheticDrivetrain(), syntheticRoadLoad(), strategy, { duration: 12, dt: 1 / 960, sampleEvery: 48 });
    expect(Math.abs(a.timeTo100 / b.timeTo100 - 1)).toBeLessThan(0.01);
  });

  it('en yüksek vitesteki son hız, bağımsız hesaplanan kuvvet dengesine eşittir (±%0.5)', () => {
    // Beklenen: i·(η·T_b(ω) − T_sürüklenme − c_v·ω) / r = F_yol(v),  ω = i·v/r.
    const dtp = syntheticDrivetrain(), load = syntheticRoadLoad();
    const i = dtp.gearbox.ratios.at(-1)! * dtp.rearAxle!.finalDriveRatio;
    const eta = dtp.gearbox.efficiency * dtp.rearAxle!.finalDriveEfficiency;
    const surplus = (v: number): number => {
      const w = (i * v) / load.wheelRadius;
      const tb = steadyState(engine, w, 1, AMB).brakeTorque;
      return (i * (eta * tb - dtp.gearbox.dragTorque - dtp.gearbox.viscousDrag * w)) / load.wheelRadius - roadLoadForce(load, v, AMB);
    };
    let lo = 30, hi = 80;
    for (let k = 0; k < 60; k++) { const m = 0.5 * (lo + hi); if (surplus(m) > 0) lo = m; else hi = m; }
    const vExpected = 0.5 * (lo + hi);

    const { powertrain: pt } = noSlipPowertrain(engine, dtp, load);
    const top = dtp.gearbox.ratios.length;
    const v0 = vExpected * 0.97;
    pt.drivetrain.setGear(top);
    pt.drivetrain.wheelSpeeds.set([0, 0, v0 / load.wheelRadius, v0 / load.wheelRadius]);
    pt.drivetrain.engineSpeed = (i * v0) / load.wheelRadius;
    const tq = new Float64Array(4);
    for (let k = 0; k < 240 * 200; k++) {
      const v = pt.drivetrain.wheelSpeeds[2]! * load.wheelRadius;
      const per = (-roadLoadForce(load, v, AMB) * load.wheelRadius) / 2;
      tq[2] = per; tq[3] = per;
      pt.step(1 / 240, { throttle: 1, clutch: 0, gear: top, ignition: true, starter: false }, tq, AMB);
    }
    const vFinal = pt.drivetrain.wheelSpeeds[2]! * load.wheelRadius;
    expect(Math.abs(vFinal / vExpected - 1)).toBeLessThan(0.005);
  });
});

describe('sentetik araç', () => {
  it('düz zeminde oturur: ΣFz = m·g, durgun', () => {
    const world = new World({ invariantPolicy: 'throw' });
    const veh = new Vehicle(syntheticVehicle(), new FlatGround(SURFACES.dryAsphalt));
    veh.attach(world);
    veh.placeOnGround(0, 0, 0);
    for (let i = 0; i < 720; i++) world.step();
    const fz = veh.corners.reduce((s, c) => s + c.Fz, 0);
    expect(fz / (1500 * 9.80665)).toBeCloseTo(1, 6);
    expect(veh.body.linearVelocity.length()).toBeLessThan(1e-4);
  });
});
