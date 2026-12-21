/**
 * Motor modeli testleri.
 *
 * Makullük aralıkları (testlerden önce, genel motor mühendisliği bilgisine
 * göre belirlendi; sentetik motor için geniş tutuldu):
 *   - atmosferik benzinli motor, tam gazda BMEP: 8–14 bar
 *   - en iyi kısmi yük BSFC: 220–300 g/kWh; tam gazda (zengin) < 360 g/kWh
 *   - en iyi fren verimi: 0.27–0.37
 *   - 3.0 L motor, 3000 rpm, kapalı gaz, yakıt kesik: motor freni 20–80 N·m
 */
import { describe, expect, it } from 'vitest';
import {
  CRITICAL_PRESSURE_RATIO,
  Drivetrain,
  Engine,
  ISA_SEA_LEVEL,
  Powertrain,
  Table1D,
  calibrateVolumetricEfficiency,
  compressibleFlowFunction,
  orificeMassFlow,
  solveAirPath,
  steadyState,
  type AmbientConditions,
  type DriverControls,
} from '../src/index.ts';
import { rpm, testDrivetrain, testEngine } from './fixtures.ts';

const AMB = ISA_SEA_LEVEL;
const p = testEngine();

describe('Table1D', () => {
  it('parçalı doğrusal interpolasyon ve uçlarda sabit değer', () => {
    const t = new Table1D([0, 1, 3], [10, 20, 0]);
    expect(t.evaluate(0.5)).toBe(15);
    expect(t.evaluate(2)).toBe(10);
    expect(t.evaluate(-5)).toBe(10);
    expect(t.evaluate(99)).toBe(0);
  });
  it('artan olmayan x ve NaN değerleri reddeder', () => {
    expect(() => new Table1D([0, 0], [1, 2])).toThrow();
    expect(() => new Table1D([0, 1], [1, Number.NaN])).toThrow();
  });
});

describe('sıkıştırılabilir akış', () => {
  it('boğulmuş akış değeri γ=1.4 için 0.6847 ve kritik oranda süreklilik', () => {
    expect(compressibleFlowFunction(0.1)).toBeCloseTo(0.684731, 5);
    expect(CRITICAL_PRESSURE_RATIO).toBeCloseTo(0.528282, 5);
    const a = compressibleFlowFunction(CRITICAL_PRESSURE_RATIO - 1e-9);
    const b = compressibleFlowFunction(CRITICAL_PRESSURE_RATIO + 1e-9);
    expect(Math.abs(a - b)).toBeLessThan(1e-6);
  });
  it('basınç farkı yoksa akış yok; oran azaldıkça akış artar (boğulmaya kadar)', () => {
    expect(compressibleFlowFunction(1)).toBe(0);
    let prev = 0;
    for (const pr of [0.99, 0.9, 0.8, 0.7, 0.6, 0.53]) {
      const v = compressibleFlowFunction(pr);
      expect(v).toBeGreaterThan(prev);
      prev = v;
    }
  });
});

describe('hava yolu (yarı-statik manifold)', () => {
  it('çözümde gaz kelebeği akışı = silindir akışı (kütle korunumu)', () => {
    for (const [n, th] of [[800, 0.0], [3000, 0.1], [3000, 0.3], [6000, 1]] as const) {
      const area = 2e-6 + 0.006 * (1 - Math.cos((th * Math.PI) / 2));
      const r = solveAirPath(p, rpm(n), area, AMB, { manifoldPressure: 0, exhaustPressure: 0, airMassFlow: 0 });
      const th_flow = orificeMassFlow(0.8, area, AMB.pressure, AMB.temperature, r.manifoldPressure);
      expect(Math.abs(th_flow - r.airMassFlow) / r.airMassFlow).toBeLessThan(1e-9);
      expect(r.manifoldPressure).toBeLessThanOrEqual(AMB.pressure);
    }
  });
  it('motor dururken manifold basıncı ortam basıncıdır ve akış yoktur', () => {
    const r = steadyState(p, 0, 0.5, AMB);
    expect(r.manifoldPressure).toBe(AMB.pressure);
    expect(r.airMassFlow).toBe(0);
    expect(r.combustionTorque).toBe(0);
    expect(r.pumpingTorque).toBe(0);
  });
});

describe('kararlı durum makullüğü (sentetik motor)', () => {
  const speeds = [1000, 2000, 3000, 4000, 5000, 6000, 7000].map(rpm);

  it('tam gaz BMEP 8–14 bar aralığında', () => {
    for (const w of speeds) {
      const bmep = (4 * Math.PI * steadyState(p, w, 1, AMB).brakeTorque) / p.displacement;
      expect(bmep).toBeGreaterThan(8e5);
      expect(bmep).toBeLessThan(14e5);
    }
  });

  it('BSFC: en iyi kısmi yük 220–300 g/kWh; tam gaz < 360 g/kWh; fren verimi 0.27–0.37', () => {
    let best = Infinity;
    for (const w of speeds) {
      for (const th of [0.2, 0.3, 0.5, 0.7]) {
        const r = steadyState(p, w, th, AMB);
        if (r.brakePower > 5000) best = Math.min(best, (r.fuelMassFlow / r.brakePower) * 3.6e9);
      }
      const wot = steadyState(p, w, 1, AMB);
      expect((wot.fuelMassFlow / wot.brakePower) * 3.6e9).toBeLessThan(360);
    }
    expect(best).toBeGreaterThan(220);
    expect(best).toBeLessThan(300);
    const eff = 3.6e9 / (best * p.fuel.lowerHeatingValue);
    expect(eff).toBeGreaterThan(0.27);
    expect(eff).toBeLessThan(0.37);
  });

  it('sabit devirde tork ve manifold basıncı gaz konumuyla artar', () => {
    let prevT = -Infinity, prevP = 0;
    for (const th of [0, 0.05, 0.1, 0.2, 0.3, 0.5, 0.7, 1]) {
      const r = steadyState(p, rpm(3000), th, AMB);
      expect(r.brakeTorque).toBeGreaterThan(prevT);
      expect(r.manifoldPressure).toBeGreaterThan(prevP);
      prevT = r.brakeTorque;
      prevP = r.manifoldPressure;
    }
  });

  it('motor freni (kapalı gaz, yakıt kesik): negatif, devirle büyür, 3000 rpm’de 20–80 N·m', () => {
    let prev = 0;
    for (const n of [1500, 3000, 5000, 7000]) {
      const t = steadyState(p, rpm(n), 0, AMB, { fuel: false }).brakeTorque;
      expect(t).toBeLessThan(prev);
      prev = t;
    }
    const t3000 = -steadyState(p, rpm(3000), 0, AMB, { fuel: false }).brakeTorque;
    expect(t3000).toBeGreaterThan(20);
    expect(t3000).toBeLessThan(80);
  });

  it('rakım: 2000 m ISA’da yanma torku hava yoğunluğu oranında düşer (±%2)', () => {
    const alt: AmbientConditions = { pressure: 79_495, temperature: 275.15 };
    const rhoRatio = (alt.pressure / alt.temperature) / (AMB.pressure / AMB.temperature);
    const ratio = steadyState(p, rpm(4000), 1, alt).combustionTorque / steadyState(p, rpm(4000), 1, AMB).combustionTorque;
    expect(Math.abs(ratio / rhoRatio - 1)).toBeLessThan(0.02);
  });

  it('sıcak hava (40 °C) tam gaz torkunu düşürür', () => {
    const hot: AmbientConditions = { pressure: 101_325, temperature: 313.15 };
    expect(steadyState(p, rpm(4000), 1, hot).brakeTorque).toBeLessThan(steadyState(p, rpm(4000), 1, AMB).brakeTorque);
  });
});

describe('hacimsel verim kalibrasyonu', () => {
  // Sentetik hedef eğri (gerçek bir motorun verisi değildir).
  const target = [
    [1500, 230], [2500, 250], [3500, 268], [4500, 280], [5500, 275], [6500, 255], [7500, 215],
  ].map(([n, t]) => ({ omega: rpm(n!), torque: t! }));

  it('kalibre edilen η_v ile model hedef torkları 1e-6 içinde üretir', () => {
    const cal = calibrateVolumetricEfficiency(p, target, AMB);
    for (const e of cal.relativeErrors) expect(e).toBeLessThan(1e-6);
    const calibrated = { ...p, volumetricEfficiency: cal.volumetricEfficiency };
    for (const pt of target) {
      expect(steadyState(calibrated, pt.omega, 1, AMB).brakeTorque).toBeCloseTo(pt.torque, 4);
    }
    for (const v of cal.volumetricEfficiency.ys) {
      expect(v).toBeGreaterThan(0.6);
      expect(v).toBeLessThan(1.2);
    }
  });

  it('fiziksel olarak elde edilemeyen hedefi reddeder (3.0 L atmosferik 600 N·m)', () => {
    expect(() => calibrateVolumetricEfficiency(p, [{ omega: rpm(4000), torque: 600 }], AMB)).toThrow(/elde edilemiyor/);
  });
});

// ---------------------------------------------------------------------------
// ECU davranışları (zaman adımlı, boşta vites)
// ---------------------------------------------------------------------------

function neutralPowertrain(startRpm: number): Powertrain {
  const pt = new Powertrain(p, testDrivetrain());
  pt.drivetrain.engineSpeed = rpm(startRpm);
  pt.drivetrain.inputShaftSpeed = rpm(startRpm);
  return pt;
}

function run(pt: Powertrain, seconds: number, c: Partial<DriverControls>, onStep?: (t: number) => void): void {
  const dt = 1 / 240;
  const ctl: DriverControls = { throttle: 0, clutch: 0, gear: 0, ignition: true, starter: false, ...c };
  const zero = [0, 0, 0, 0];
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    pt.step(dt, ctl, zero, AMB);
    onStep?.(i * dt);
  }
}

describe('ECU (boşta vites)', () => {
  it('rölanti: 800 rpm’de 10 s sonra ±15 rpm içinde ve kararlı', () => {
    const pt = neutralPowertrain(1200);
    let lo = Infinity, hi = -Infinity;
    run(pt, 10, {}, (t) => {
      if (t > 7) {
        lo = Math.min(lo, pt.drivetrain.engineSpeed);
        hi = Math.max(hi, pt.drivetrain.engineSpeed);
      }
    });
    expect(Math.abs(pt.drivetrain.engineSpeed - rpm(800))).toBeLessThan(rpm(15));
    expect(hi - lo).toBeLessThan(rpm(10));
  });

  it('marş: duran motor 1.5 s marşla çalışır ve rölantiye oturur', () => {
    const pt = neutralPowertrain(0);
    run(pt, 1.5, { starter: true });
    run(pt, 8, { starter: false });
    expect(Math.abs(pt.drivetrain.engineSpeed - rpm(800))).toBeLessThan(rpm(20));
  });

  it('devir kesici: boşta tam gazda devir sınırın 100 rpm üstüne çıkmaz, sınır civarında kalır', () => {
    const pt = neutralPowertrain(3000);
    let max = 0, minAfter = Infinity;
    run(pt, 4, { throttle: 1 }, (t) => {
      max = Math.max(max, pt.drivetrain.engineSpeed);
      if (t > 2) minAfter = Math.min(minAfter, pt.drivetrain.engineSpeed);
    });
    expect(max).toBeLessThan(rpm(7600));
    expect(minAfter).toBeGreaterThan(rpm(7500 - 200 - 150));
  });

  it('yavaşlamada yakıt kesme: 5000 rpm’den gaz bırakılınca yakıt kesilir, rölantiye stop etmeden döner', () => {
    const pt = neutralPowertrain(5000);
    let sawCut = false, minSpeed = Infinity;
    run(pt, 8, { throttle: 0 }, () => {
      if (pt.engine.output.fuelCut === 'overrun') sawCut = true;
      minSpeed = Math.min(minSpeed, pt.drivetrain.engineSpeed);
    });
    expect(sawCut).toBe(true);
    expect(minSpeed).toBeGreaterThan(rpm(600));
    expect(Math.abs(pt.drivetrain.engineSpeed - rpm(800))).toBeLessThan(rpm(20));
  });

  it('kontak kapatılınca motor durur ve 0’da kalır (statik sürtünme; geri dönme yalnızca yuvarlama düzeyinde)', () => {
    const pt = neutralPowertrain(800);
    let min = Infinity;
    run(pt, 6, { ignition: false }, () => (min = Math.min(min, pt.drivetrain.engineSpeed)));
    expect(Math.abs(pt.drivetrain.engineSpeed)).toBeLessThan(1e-12);
    expect(min).toBeGreaterThan(-1e-12);
  });

  it('yakıt tüketimi, yakıt akışının zaman integraline eşittir', () => {
    const pt = neutralPowertrain(2000);
    let integral = 0;
    const dt = 1 / 240;
    run(pt, 3, { throttle: 0.3 }, () => (integral += pt.engine.output.fuelMassFlow * dt));
    expect(pt.engine.fuelUsed).toBeCloseTo(integral, 15);
    expect(pt.engine.fuelUsed).toBeGreaterThan(0);
  });

  it('geçersiz motor parametreleri reddedilir', () => {
    expect(() => new Engine(testEngine({ displacement: 0 }))).toThrow();
    expect(() => new Engine(testEngine({ combustionEfficiencyFactor: 1.5 }))).toThrow(/inandırıcı değil/);
    expect(Drivetrain).toBeDefined();
  });
});
