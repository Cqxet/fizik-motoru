/**
 * Motor ısıl modeli ve hasar (Aşama 9), birim testleri. Parametreler
 * sentetiktir (E46 tahminleriyle aynı mertebe).
 */
import { describe, expect, it } from 'vitest';
import { EngineThermal, SEIZED_FRICTION_SCALE, validateEngineThermal, type EngineHeatInputs, type EngineThermalParams } from '../src/index.ts';

const RPM = (2 * Math.PI) / 60;
const P: EngineThermalParams = {
  coolantHeatCapacity: 80e3, oilHeatCapacity: 15e3, wallHeatFraction: 0.45, frictionToOilFraction: 0.6,
  oilCoolantConductance: 200, sumpConductance: { g0: 10, g1: 1.5 }, engineSurfaceConductance: 15,
  radiator: { area: 0.35, ramFactor: 0.25, fanAirSpeed: 4, effectiveness: 0.7, pumpCapacityPerRadS: 12 },
  thermostat: { openStart: 361.15, openFull: 373.15 }, fan: { on: 375.15, off: 369.15 },
  damage: { overrevSpeed: 8600 * RPM, overrevRate: 40, coolantBoil: 398.15, overheatRate: 0.002, oilLimit: 423.15, oilRate: 0.002 },
};
const T20 = 293.15;
/** 120 km/h seyir mertebesi: ≈ 3500 d/d, ≈ 25 kW mil gücü. */
const cruise: EngineHeatInputs = {
  omega: 3500 * RPM, fuelMassFlow: 1.9e-3, lowerHeatingValue: 43e6, combustionTorque: 95, frictionTorque: 22,
  vehicleSpeed: 33.3, airTemperature: T20, airDensity: 1.2,
};

function run(th: EngineThermal, inp: EngineHeatInputs, seconds: number, dt = 1 / 240): void {
  for (let i = 0; i < Math.round(seconds / dt); i++) th.step(inp, dt);
}

describe('motor ısıl modeli', () => {
  it('parametre denetimi tutarsız değerleri reddeder', () => {
    expect(() => validateEngineThermal(P)).not.toThrow();
    expect(() => validateEngineThermal({ ...P, thermostat: { openStart: 370, openFull: 360 } })).toThrow();
    expect(() => validateEngineThermal({ ...P, wallHeatFraction: 1.2 })).toThrow();
    expect(() => validateEngineThermal({ ...P, fan: { on: 360, off: 370 } })).toThrow();
  });

  it('enerji korunur: depolanan ısı değişimi = giren − çıkan (her adım, makine duyarlığında)', () => {
    const th = new EngineThermal(P, 365);
    const dt = 1 / 240;
    for (let i = 0; i < 2000; i++) {
      const E0 = P.coolantHeatCapacity * th.coolantTemperature + P.oilHeatCapacity * th.oilTemperature;
      th.step(cruise, dt);
      const E1 = P.coolantHeatCapacity * th.coolantTemperature + P.oilHeatCapacity * th.oilTemperature;
      const h = th.heat;
      const net = h.wall + h.friction - h.radiator - h.surface - h.sump;
      expect(Math.abs((E1 - E0) / dt - net)).toBeLessThan(1e-6 * Math.max(1, Math.abs(h.wall)));
    }
  });

  it('soğuk motor rölantide ısınır (≈20–30 dk, rölantide ısınmanın bilinen yavaşlığı); termostat açılana kadar radyatör ısı atmaz', () => {
    const idle: EngineHeatInputs = { ...cruise, omega: 850 * RPM, fuelMassFlow: 0.25e-3, combustionTorque: 25, frictionTorque: 12, vehicleSpeed: 0 };
    const th = new EngineThermal(P, T20);
    let prev = th.coolantTemperature;
    let tOpen = NaN;
    for (let k = 0; k < 300; k++) {
      run(th, idle, 10);
      if (Number.isNaN(tOpen) && th.coolantTemperature >= P.thermostat.openStart) tOpen = 10 * (k + 1);
      if (th.coolantTemperature < P.thermostat.openStart - 0.01) {
        expect(th.heat.radiator).toBe(0);
        expect(th.coolantTemperature).toBeGreaterThan(prev);
      }
      prev = th.coolantTemperature;
    }
    expect(tOpen).toBeGreaterThan(15 * 60);
    expect(tOpen).toBeLessThan(40 * 60);
    expect(th.coolantTemperature).toBeLessThan(P.thermostat.openFull);
  });

  it('seyirde dengeye gelir: termostat aralığında, net ısı ≈ 0, hasar yok', () => {
    const th = new EngineThermal(P, 365);
    run(th, cruise, 1200);
    const h = th.heat;
    expect(th.coolantTemperature).toBeGreaterThan(P.thermostat.openStart);
    expect(th.coolantTemperature).toBeLessThan(P.thermostat.openFull);
    expect(Math.abs(h.wall + h.friction - h.radiator - h.surface - h.sump)).toBeLessThan(0.01 * h.wall);
    expect(th.damage).toBe(0);
  });

  it('fan histerezisle açılır ve kapanır', () => {
    const th = new EngineThermal(P, P.fan.on + 0.1);
    th.step({ ...cruise, vehicleSpeed: 0 }, 1e-3);
    expect(th.fanOn).toBe(true);
    th.coolantTemperature = 0.5 * (P.fan.on + P.fan.off);
    th.step({ ...cruise, vehicleSpeed: 0 }, 1e-3);
    expect(th.fanOn).toBe(true);
    th.coolantTemperature = P.fan.off - 0.1;
    th.step({ ...cruise, vehicleSpeed: 0 }, 1e-3);
    expect(th.fanOn).toBe(false);
  });

  it('duran araçta tam yük: soğutma yetmez, su kaynama sıcaklığını geçer, hasar artar ve güç düşer', () => {
    const fullLoad: EngineHeatInputs = { ...cruise, omega: 6000 * RPM, fuelMassFlow: 15e-3, combustionTorque: 400, frictionTorque: 45, vehicleSpeed: 0 };
    const th = new EngineThermal(P, 365);
    let prevD = 0;
    for (let k = 0; k < 120 && !th.seized; k++) {
      run(th, fullLoad, 10);
      expect(th.damage).toBeGreaterThanOrEqual(prevD);
      prevD = th.damage;
    }
    expect(th.coolantTemperature).toBeGreaterThan(P.damage.coolantBoil);
    expect(th.damage).toBeGreaterThan(0);
    expect(th.combustionScale).toBeLessThan(1);
    expect(th.frictionScale).toBeGreaterThan(1);
  });

  it('aşırı devir hasarı: ḋ = k·((ω − ω_mek)/ω_mek)²; d = 1\'de motor kilitlenir', () => {
    const th = new EngineThermal(P, 365);
    const w = 9500 * RPM;
    th.step({ ...cruise, omega: w }, 0.01);
    expect(th.damage).toBeCloseTo(0.01 * 40 * ((w - P.damage.overrevSpeed) / P.damage.overrevSpeed) ** 2, 12);
    run(th, { ...cruise, omega: 12000 * RPM }, 5);
    expect(th.seized).toBe(true);
    expect(th.combustionScale).toBe(0);
    expect(th.frictionScale).toBe(SEIZED_FRICTION_SCALE);
    expect(th.damage).toBe(1);
  });
});
