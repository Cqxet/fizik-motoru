/**
 * Aşama 2 ölçümü: motor ve aktarma organı adımının maliyeti (240 Hz bütçesi 4.167 ms).
 * Sentetik motor/aktarma verisi kullanılır (bkz. @ccs/dyno synthetic.ts).
 */
import { Drivetrain, Engine, ISA_SEA_LEVEL, Powertrain, steadyState, twoWayLsd } from '@ccs/physics-core';
import { rpmToRad, syntheticDrivetrain, syntheticEngine } from '@ccs/dyno';
import type { BenchCase } from '../src/harness.ts';

const DT = 1 / 240;

export function powertrainCases(): BenchCase[] {
  const engineParams = syntheticEngine();

  const engine = new Engine(engineParams);
  const inputs = { throttle: 0.4, ignition: true, starter: false };
  let w = rpmToRad(3000);
  const engineCase: BenchCase = {
    name: 'Engine.update (hava yolu çözümü + ECU)',
    fn: () => {
      w = w > rpmToRad(6000) ? rpmToRad(2000) : w + 0.37;
      engine.update(w, inputs, ISA_SEA_LEVEL, DT);
    },
  };

  const steadyCase: BenchCase = {
    name: 'steadyState (tek nokta)',
    fn: () => {
      steadyState(engineParams, rpmToRad(4000), 0.6, ISA_SEA_LEVEL);
    },
  };

  function drivetrainCase(name: string, lsd: boolean): BenchCase {
    const base = syntheticDrivetrain();
    const d = new Drivetrain({
      ...base,
      engineInertia: engineParams.inertia,
      rearAxle: { ...base.rearAxle!, differential: lsd ? twoWayLsd(0.3, 40) : { type: 'open' } },
    });
    d.setGear(3);
    d.engineSpeed = rpmToRad(4000);
    const torques = [0, 0, -300, -900];
    const inp = { engineDriveTorque: 200, engineFrictionCapacity: 30, clutchPedal: 0 };
    return {
      name,
      fn: () => {
        if (d.engineSpeed > rpmToRad(7000)) { d.engineSpeed = rpmToRad(3000); d.wheelSpeeds.fill(0); }
        d.step(DT, inp, torques);
      },
    };
  }

  const pt = new Powertrain(engineParams, syntheticDrivetrain());
  pt.drivetrain.setGear(2);
  pt.drivetrain.engineSpeed = rpmToRad(3000);
  const ctl = { throttle: 1, clutch: 0, gear: 2, ignition: true, starter: false };
  const wt = [0, 0, -400, -400];
  const powertrainCase: BenchCase = {
    name: 'Powertrain.step (motor + aktarma, açık diferansiyel)',
    fn: () => {
      if (pt.drivetrain.engineSpeed > rpmToRad(7000)) { pt.drivetrain.engineSpeed = rpmToRad(3000); pt.drivetrain.wheelSpeeds.fill(0); }
      pt.step(DT, ctl, wt, ISA_SEA_LEVEL);
    },
  };

  return [engineCase, steadyCase, drivetrainCase('Drivetrain.step (açık diferansiyel)', false), drivetrainCase('Drivetrain.step (2-way LSD, kayan)', true), powertrainCase];
}
