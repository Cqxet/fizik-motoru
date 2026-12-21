/**
 * Aşama 9: E46 M3'te motor ısıl modeli ve mekanik hasar, araç içinde.
 * Hasar hızları ve ısıl katsayılar tahminidir (estimates.ts); burada
 * bağlantı ve yön sınanır: seyirde termostat aralığı, yanlış vites
 * küçültmede aşırı devir hasarı ve sonrasında güç kaybı.
 */
import { describe, expect, it } from 'vitest';
import { Engine, ISA_SEA_LEVEL } from '@ccs/physics-core';
import { e46M3EuModel } from '@ccs/vehicle-data';
import { drive, setRolling, speedOf, startSession } from '@ccs/dyno';

const RPM = (2 * Math.PI) / 60;
const p = e46M3EuModel().params;
const th = p.engineThermal!;

describe('E46 motor ısısı ve hasar', () => {
  it('120 km/h seyirde 3 dk: su termostat aralığında, yağ 130 °C altında, hasar yok', () => {
    const s = startSession(p);
    const v0 = 120 / 3.6;
    setRolling(s, v0, 5);
    drive(s, 180, (ss) => ({ gear: 5, throttle: Math.min(Math.max(0.15 + 0.3 * (v0 - speedOf(ss.veh)), 0), 1) }));
    const t = s.veh.engineThermal!;
    expect(t.coolantTemperature).toBeGreaterThan(th.thermostat.openStart);
    expect(t.coolantTemperature).toBeLessThan(th.thermostat.openFull);
    expect(t.oilTemperature).toBeLessThan(403.15);
    expect(t.damage).toBe(0);
  }, 60_000);

  it('normal tam gaz hızlanmada (devir kesici 8000 d/d) hasar oluşmaz', () => {
    const s = startSession(p);
    setRolling(s, 30 / 3.6, 1);
    let gear = 1;
    drive(s, 25, (ss) => {
      const d = ss.veh.powertrain.drivetrain;
      if (d.engineSpeed > 7850 * RPM && gear < 6) gear++;
      return { gear, throttle: 1 };
    });
    expect(s.veh.engineThermal!.damage).toBe(0);
  }, 60_000);

  it('160 km/h\'de 5.\'den 2.\'ye yanlış vites: devir mekanik sınırı aşar, hasar oluşur, aynı devirdeki tork düşer', () => {
    const s = startSession(p);
    setRolling(s, 160 / 3.6, 5);
    drive(s, 0.5, () => ({ gear: 5, throttle: 0.3 }));
    let maxOmega = 0;
    drive(s, 2, () => ({ gear: 2, clutch: 0, throttle: 0 }), (ss) => { maxOmega = Math.max(maxOmega, ss.veh.powertrain.drivetrain.engineSpeed); return false; });
    const t = s.veh.engineThermal!;
    expect(maxOmega).toBeGreaterThan(th.damage.overrevSpeed);
    expect(t.damage).toBeGreaterThan(0.01);
    // Hasarlı motor: aynı devir ve tam gazda yanma torku (1 − 0.5·d) katı, sürtünme (1 + 3·d) katı.
    const ref = new Engine(p.engine), hurt = s.veh.powertrain.engine;
    const ctl = { throttle: 1, clutch: 0, gear: 3, ignition: true, starter: false };
    const a = ref.update(5000 * RPM, ctl, ISA_SEA_LEVEL, 1 / 240);
    const aComb = a.combustionTorque, aFric = a.frictionTorqueCapacity;
    const b = hurt.update(5000 * RPM, ctl, ISA_SEA_LEVEL, 1 / 240);
    expect(b.combustionTorque / aComb).toBeCloseTo(1 - 0.5 * t.damage, 6);
    expect(b.frictionTorqueCapacity / aFric).toBeCloseTo(1 + 3 * t.damage, 6);
  }, 60_000);
});
