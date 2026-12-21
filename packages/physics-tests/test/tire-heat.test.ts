/**
 * Aşama 9: E46'da üç düğümlü lastik ısısı ve basınç, araç içinde.
 */
import { describe, expect, it } from 'vitest';
import { e46M3EuModel } from '@ccs/vehicle-data';
import { drive, setRolling, speedOf, startSession } from '@ccs/dyno';

const p = e46M3EuModel().params;

describe('E46 lastik ısısı ve basıncı', () => {
  it('seyirde iç hava ısınır ve basınç ideal gaz yasasına göre artar; ayar basıncı T_ref\'te geçerli', () => {
    const s = startSession(p);
    const L = p.tires[0].thermal.layered!;
    // Sokak hamuru en iyi sıcaklığı = T_ref: başlangıçta ayar basıncı (1 s oturmada çok az soğur).
    for (const c of s.veh.corners) expect(Math.abs(c.tirePressure / 240e3 - 1)).toBeLessThan(0.005);
    s.veh.setTireTemperatures(293.15); // soğuk lastikler
    expect(s.veh.corners[0]!.tirePressure).toBeCloseTo(240e3 * 293.15 / L.pressureReferenceTemperature, 3);
    const v0 = 120 / 3.6;
    setRolling(s, v0, 5);
    drive(s, 120, (ss) => ({ gear: 5, throttle: Math.min(Math.max(0.15 + 0.3 * (v0 - speedOf(ss.veh)), 0), 1) }));
    for (const c of s.veh.corners) {
      expect(c.tireGasTemperature).toBeGreaterThan(293.15);
      expect(c.tirePressure).toBeCloseTo(240e3 * c.tireGasTemperature / L.pressureReferenceTemperature, 3);
    }
  }, 60_000);
});
