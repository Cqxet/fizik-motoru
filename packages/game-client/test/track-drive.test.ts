/**
 * Başsız (tarayıcısız) sürüş: E46 modeli test pistinde klavye girdisi
 * modülüyle sürülür. Sahnenin kullandığı zemin ve girdi kodu, fizik
 * çekirdeğiyle birlikte burada sınanır.
 */
import { describe, expect, it } from 'vitest';
import { Vehicle, World } from '@ccs/physics-core';
import { e46M3EuModel } from '@ccs/vehicle-data';
import { DriverInput, defaultDriverInputParams } from '../src/input/driver-input.ts';
import { testTrackGround } from '../src/scenes/test-track.ts';

describe('test pistinde sürüş (E46, klavye girdisi)', () => {
  it('kalkış, vites, sol izde tümsek ve fren: değerler sonlu, araç şeritte kalır', () => {
    const p = e46M3EuModel().params;
    const world = new World({ frequency: 240, invariantPolicy: 'throw' });
    const veh = new Vehicle(p, testTrackGround());
    veh.attach(world);
    veh.placeOnGround(0, 2, 0); // sol izde: sol tekerlekler tümseğe basar
    const d = new DriverInput(defaultDriverInputParams(p.steering.maxSteeringWheelAngle, 6));
    const d0 = veh.powertrain.drivetrain;
    d0.engineSpeed = 1500 * (Math.PI / 30);
    let maxFzFL = 0, t = 0;
    d.shiftUp();
    d.keys.throttle = true;
    for (let i = 0; i < 240 * 25; i++) {
      t = i / 240;
      const v = Math.hypot(veh.body.linearVelocity.x, veh.body.linearVelocity.y);
      if (d0.engineSpeed > 6500 * (Math.PI / 30) && d.gear < 4) d.shiftUp();
      if (veh.body.position.x > 200) { d.keys.throttle = false; d.keys.brake = true; }
      const launch = d.gear === 1 && v < 6 ? Math.min(Math.max((3000 - d0.engineSpeed * 30 / Math.PI) / 1500, 0), 1) : 0;
      veh.controls = d.update(1 / 240, v, launch);
      world.step();
      if (veh.body.position.x > 148 && veh.body.position.x < 154) maxFzFL = Math.max(maxFzFL, veh.corners[0]!.Fz);
      if (d.keys.brake && v < 0.1) break;
    }
    expect(veh.body.position.x).toBeGreaterThan(200);
    expect(Math.abs(veh.body.position.y - 2)).toBeLessThan(1.5);
    // Tümsekte sol ön teker yükü statik değerin (≈3.7 kN) belirgin üstüne çıkar.
    expect(maxFzFL).toBeGreaterThan(5000);
    expect(Number.isFinite(veh.body.position.z)).toBe(true);
    expect(t).toBeLessThan(25);
  }, 60_000);
});
