/**
 * BMW E46 M3 (AB) fizik modeli: veri kaynakları, iç tutarlılık, motor
 * kalibrasyonu, statik oturma ve modifiye sistemiyle birlikte çalışma.
 * Performans karşılaştırması (0–100, fren, skidpad) Aşama 6'dadır.
 */
import { describe, expect, it } from 'vitest';
import { FlatGround, ISA_SEA_LEVEL, SURFACES, Vehicle, World, steadyState, type VehicleControls } from '@ccs/physics-core';
import { E46_M3_EU_ESTIMATES, E46_M3_EU_SPECS, E46_M3_SOURCE_IDS, e46M3EuModel, summarizeProvenance, validateProvenance } from '@ccs/vehicle-data';
import { buildVehicle, validateBaseVehicle } from '@ccs/tuning-system';

const G = 9.80665;
const RPM = (2 * Math.PI) / 60;
const model = e46M3EuModel();

describe('E46 M3 veri kaynakları', () => {
  it('tahmini değerler dosyası: her sayı kaynaklı/notlu, çıplak sayı yok; tahmini ya da (Aşama 6) kalibre', () => {
    expect(validateProvenance(E46_M3_EU_ESTIMATES, E46_M3_SOURCE_IDS, { allowBareNumbersAt: new Set(['schemaVersion']) })).toEqual([]);
    const s = summarizeProvenance(E46_M3_EU_ESTIMATES);
    expect(s.estimated + s.calibrated).toBe(s.total);
    expect(s.calibrated).toBe(3);
    expect(s.total).toBeGreaterThan(50);
  });

  it('veri durumu: ölçülmüş ve tahmini sayılar raporlanabilir', () => {
    const m = summarizeProvenance(E46_M3_EU_SPECS), e = summarizeProvenance(E46_M3_EU_ESTIMATES);
    expect(m.measured).toBeGreaterThan(40);
    expect(e.estimated).toBeGreaterThan(50);
  });
});

describe('E46 M3 modeli', () => {
  it('kütle elemanları toplamı params ile aynı (modifiye sistemi için geçerli temel araç)', () => {
    expect(validateBaseVehicle({ id: model.id, params: model.params, massElements: model.massElements, slots: model.slots })).toEqual([]);
  });

  it('BMW verisi modele doğru taşınmış: kütle, dingil, iz, oranlar, cX·A', () => {
    const p = model.params;
    expect(p.massProperties.mass).toBe(1495);
    expect(p.corners[0]!.geometry.hubPosition.x - p.corners[2]!.geometry.hubPosition.x).toBeCloseTo(2.731, 9);
    expect(p.corners[0]!.geometry.hubPosition.y - p.corners[1]!.geometry.hubPosition.y).toBeCloseTo(1.508, 9);
    expect(p.corners[2]!.geometry.hubPosition.y - p.corners[3]!.geometry.hubPosition.y).toBeCloseTo(1.525, 9);
    expect(p.drivetrain.gearbox.ratios).toEqual([4.227, 2.528, 1.669, 1.226, 1.0, 0.828]);
    expect(p.drivetrain.rearAxle!.finalDriveRatio).toBe(3.62);
    expect(p.steering.ratio).toBe(15.4);
    expect(p.aero.elements.reduce((s, e) => s + e.dragArea, 0)).toBeCloseTo(0.688, 12);
    expect(p.brakes.front.discOuterDiameter).toBe(0.325);
    expect(p.brakes.rear.discOuterDiameter).toBe(0.328);
  });

  it('motor kalibrasyonu: 4900 d/d\'de 365 N·m ve 7900 d/d\'de 252 kW (±%0.5, ISA koşulları)', () => {
    for (const err of model.torqueCalibrationErrors) expect(err).toBeLessThan(1e-3);
    const e = model.params.engine;
    const t4900 = steadyState(e, 4900 * RPM, 1, ISA_SEA_LEVEL).brakeTorque;
    const p7900 = steadyState(e, 7900 * RPM, 1, ISA_SEA_LEVEL).brakeTorque * 7900 * RPM;
    expect(Math.abs(t4900 / 365 - 1)).toBeLessThan(0.005);
    expect(Math.abs(p7900 / 252e3 - 1)).toBeLessThan(0.005);
    // Hacimsel verim fiziksel aralıkta (atmosferik motor, ayarlı emme: ≤ ~1.15).
    for (const v of e.volumetricEfficiency.ys) { expect(v).toBeGreaterThan(0.6); expect(v).toBeLessThan(1.2); }
  });

  it('düz zeminde oturur: ΣFz = m·g (1e-4), ön aks payı BMW\'nin %50.3\'ü (±%1)', () => {
    const world = new World({ frequency: 240, invariantPolicy: 'throw' });
    const veh = new Vehicle(model.params, new FlatGround(SURFACES.dryAsphalt));
    veh.attach(world);
    veh.placeOnGround(0, 0, 0);
    const ctl: VehicleControls = { throttle: 0, clutch: 0, gear: 0, ignition: false, starter: false, steering: 0, brake: 0, handbrake: 1 };
    for (let i = 0; i < 3 * 240; i++) { veh.controls = ctl; world.step(); }
    const fz = veh.corners.map((c) => c.Fz);
    const sum = fz.reduce((a, b) => a + b, 0);
    expect(Math.abs(sum / (1495 * G) - 1)).toBeLessThan(1e-4);
    expect(Math.abs((fz[0]! + fz[1]!) / sum - 0.503)).toBeLessThan(0.01);
  });

  it('modifiye sistemiyle çalışır: 75 kg sürücü eklenince kütle ve ön aks payı beklenen yönde değişir', () => {
    const base = { id: model.id, params: model.params, massElements: model.massElements, slots: model.slots };
    const est = (value: number, unit: string) => ({ value, unit, provenance: 'estimated' as const, note: 'DIN sürücü kütlesi; koltuk konumu tahmini' });
    const driver = {
      schemaVersion: 1 as const, id: 'driver-75', name: 'Sürücü (75 kg)', category: 'chassis' as const, slot: 'driver',
      massAdded: [{ name: 'sürücü', mass: est(75, 'kg'), centerOfMass: { ...est(0, 'm'), value: [1.15, 0.37, 0.5] as const }, inertiaDiagonal: { ...est(0, 'kg*m^2'), value: [3, 3, 1] as const } }],
      massRemoved: [], effects: [], compatibility: { tags: [], requires: [], conflicts: [] },
    };
    const { report } = buildVehicle(base, [driver]);
    expect(report.massDelta).toBeCloseTo(75, 9);
    // Sürücü kütle merkezinin arkasında: CoG geriye kayar (ön pay azalır).
    expect(report.massProperties.centerOfMass.x).toBeLessThan(model.params.massProperties.centerOfMass.x);
  });
});
