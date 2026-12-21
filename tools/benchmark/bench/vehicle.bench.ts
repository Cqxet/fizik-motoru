/**
 * Aşama 3 ölçümü: bütün araç adımı (World.step: gövde entegrasyonu + araç
 * kuvvet üreticisi = süspansiyon, lastikler, güç aktarımı birleşik çözücüsü).
 * 240 Hz bütçesi 4.167 ms. Sentetik araç (@ccs/dyno synthetic.ts).
 */
import { FlatGround, SURFACES, Vehicle, World } from '@ccs/physics-core';
import { syntheticVehicle } from '@ccs/dyno';
import type { BenchCase } from '../src/harness.ts';

function scenario(name: string, steering: number, throttle: number, gear: number, v0: number): BenchCase {
  const world = new World({ invariantPolicy: 'throw' }) // gerçek kullanımdaki denetimler dahil;
  const veh = new Vehicle(syntheticVehicle(), new FlatGround(SURFACES.dryAsphalt));
  veh.attach(world);
  const reset = (): void => {
    veh.placeOnGround(0, 0, 0);
    veh.body.linearVelocity.set(v0, 0, 0);
    const d = veh.powertrain.drivetrain;
    d.wheelSpeeds.fill(v0 / 0.304);
    d.setGear(gear);
    d.engineSpeed = Math.max(d.inputShaftSpeed, 100);
  };
  reset();
  veh.controls = { throttle, clutch: 0, gear, ignition: true, starter: false, steering, brake: 0, handbrake: 0 };
  let n = 0;
  return {
    name,
    fn: () => {
      if (++n % 2400 === 0) reset(); // 10 s'de bir başa dön (hız/konum sınırlı kalsın)
      world.step();
    },
  };
}

export function vehicleCases(): BenchCase[] {
  return [
    scenario('World.step + Vehicle (düz, 3. vites, sabit gaz)', 0, 0.3, 3, 15),
    scenario('World.step + Vehicle (viraj, ~0.8 g)', 0.8, 0.4, 3, 20),
    scenario('World.step + Vehicle (kalkış patinajı, 1. vites tam gaz)', 0, 1, 1, 1),
  ];
}
