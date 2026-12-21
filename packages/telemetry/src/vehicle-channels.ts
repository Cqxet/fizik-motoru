/**
 * Araç için standart telemetri kanalları. Değerler SI'dır (rad/s, m/s, K);
 * devir ve km/h gibi gösterim birimleri yalnızca arayüzde dönüştürülür.
 */
import type { Vehicle } from '@ccs/physics-core';
import type { Channel } from './recorder.ts';

const CORNERS = ['FL', 'FR', 'RL', 'RR'] as const;

export function standardVehicleChannels(): Channel<Vehicle>[] {
  const ch: Channel<Vehicle>[] = [
    { name: 'speed', unit: 'm/s', sample: (v) => Math.hypot(v.body.linearVelocity.x, v.body.linearVelocity.y) },
    { name: 'x', unit: 'm', sample: (v) => v.body.position.x },
    { name: 'y', unit: 'm', sample: (v) => v.body.position.y },
    { name: 'yawRate', unit: 'rad/s', sample: (v) => v.body.angularVelocity.z },
    { name: 'lateralAccel', unit: 'm/s^2', sample: (v) => Math.hypot(v.body.linearVelocity.x, v.body.linearVelocity.y) * v.body.angularVelocity.z },
    { name: 'engineSpeed', unit: 'rad/s', sample: (v) => v.powertrain.drivetrain.engineSpeed },
    { name: 'gear', unit: '1', sample: (v) => v.controls.gear },
    { name: 'throttle', unit: '1', sample: (v) => v.controls.throttle },
    { name: 'brake', unit: '1', sample: (v) => v.controls.brake },
    { name: 'steering', unit: 'rad', sample: (v) => v.controls.steering },
    { name: 'downforce', unit: 'N', sample: (v) => v.aeroState.downforce },
    // Aşama 9: elektronik ve motor ısısı (araçta yoksa NaN).
    { name: 'escActive', unit: '1', sample: (v) => (v.esc ? (v.esc.active ? 1 : 0) : NaN) },
    { name: 'escYawRef', unit: 'rad/s', sample: (v) => (v.esc ? v.esc.referenceYawRate : NaN) },
    { name: 'limiterActive', unit: '1', sample: (v) => (v.speedLimiter ? (v.speedLimiter.active ? 1 : 0) : NaN) },
    { name: 'coolantTemp', unit: 'K', sample: (v) => v.engineThermal?.coolantTemperature ?? NaN },
    { name: 'oilTemp', unit: 'K', sample: (v) => v.engineThermal?.oilTemperature ?? NaN },
    { name: 'engineDamage', unit: '1', sample: (v) => v.engineThermal?.damage ?? NaN },
  ];
  CORNERS.forEach((c, i) => {
    ch.push(
      { name: `wheelSpeed${c}`, unit: 'rad/s', sample: (v) => v.powertrain.drivetrain.wheelSpeeds[i]! },
      { name: `Fz${c}`, unit: 'N', sample: (v) => v.corners[i]!.Fz },
      { name: `kappa${c}`, unit: '1', sample: (v) => v.corners[i]!.kappa },
      { name: `alpha${c}`, unit: 'rad', sample: (v) => v.corners[i]!.alpha },
      { name: `tireTemp${c}`, unit: 'K', sample: (v) => v.corners[i]!.tireTemperature },
      { name: `tireCarcassTemp${c}`, unit: 'K', sample: (v) => v.corners[i]!.tireCarcassTemperature },
      { name: `tirePressure${c}`, unit: 'Pa', sample: (v) => v.corners[i]!.tirePressure },
      { name: `discTemp${c}`, unit: 'K', sample: (v) => v.brakes.discTemperature[i]! },
    );
  });
  return ch;
}
