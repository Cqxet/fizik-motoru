/**
 * Aktarma organı testleri.
 *
 * Beklenen değerler, dönen ataletlerin motor miline indirgenmesi
 * (J_ind = J_giriş + J_çıkış/i_v² + (J_taşıyıcı + ΣJ_tekerlek)/(i_v·i_f)²),
 * açısal momentum korunumu ve sabit tork altında kesin ayrık çözümden gelir.
 */
import { describe, expect, it } from 'vitest';
import {
  Drivetrain,
  FrictionSolver,
  ISA_SEA_LEVEL,
  Powertrain,
  RL,
  RR,
  FL,
  FR,
  oneWayLsd,
  onePointFiveWayLsd,
  twoWayLsd,
  type DifferentialParams,
  type DriverControls,
  type DrivetrainParams,
} from '../src/index.ts';
import { rpm, testDrivetrain, testEngine } from './fixtures.ts';

const DT = 1 / 240;

/** Kayıpsız (verim 1, sürüklenme 0) arkadan itişli aktarma organı. */
function lossless(over: Partial<DrivetrainParams> = {}): DrivetrainParams {
  const base = testDrivetrain();
  return {
    ...base,
    engineInertia: 0.15,
    gearbox: { ...base.gearbox, efficiency: 1, dragTorque: 0, viscousDrag: 0 },
    rearAxle: { ...base.rearAxle!, finalDriveEfficiency: 1 },
    clutch: { maxTorque: 1e9, engagedBelow: 0.15, disengagedAbove: 0.85 },
    ...over,
  } as DrivetrainParams;
}

function reflectedInertia(p: DrivetrainParams, ig: number): number {
  const i = ig * p.rearAxle!.finalDriveRatio;
  return p.gearbox.inputInertia + p.gearbox.outputInertia / (ig * ig) + (p.rearAxle!.carrierInertia + p.wheelInertia[RL] + p.wheelInertia[RR]) / (i * i);
}

const NO_ENGINE = { engineDriveTorque: 0, engineFrictionCapacity: 0, clutchPedal: 0 };
const ZERO = [0, 0, 0, 0];

describe('FrictionSolver', () => {
  it('tek eleman: kapasite yeterliyse tek adımda kilitlenir ve momentum korunur', () => {
    // İki bağımsız atalet: J1 = 2, J2 = 3; ω1 = 10, ω2 = 0. Bağıl hız ω1 − ω2.
    const M = new Float64Array([2, 0, 0, 3]);
    const s = new FrictionSolver(M, 2, [{ name: 'c', row: new Float64Array([1, -1]), capacity: () => 1e9 }]);
    const u = new Float64Array([10, 0]);
    s.solve(u, DT);
    expect(u[0]).toBeCloseTo(4, 12); // (2·10 + 3·0)/5
    expect(u[1]).toBeCloseTo(4, 12);
  });

  it('kapasite yetersizse tam kapasiteyle kayar: Δω₁ = −C·dt/J₁', () => {
    const M = new Float64Array([2, 0, 0, 3]);
    const s = new FrictionSolver(M, 2, [{ name: 'c', row: new Float64Array([1, -1]), capacity: () => 6 }]);
    const u = new Float64Array([10, 0]);
    s.solve(u, DT, 64, 1e-13, false);
    expect(u[0]).toBeCloseTo(10 - (6 * DT) / 2, 12);
    expect(u[1]).toBeCloseTo((6 * DT) / 3, 12);
  });
});

describe('debriyaj', () => {
  it('ani kilitlenme: motor hızı J_m·ω₀/(J_m + J_ind) (indirgenmiş atalet ile momentum korunumu)', () => {
    const p = lossless();
    const d = new Drivetrain(p);
    d.setGear(1);
    d.engineSpeed = rpm(3000);
    d.step(DT, NO_ENGINE, ZERO);
    const J = reflectedInertia(p, 3.6);
    expect(d.engineSpeed).toBeCloseTo((0.15 * rpm(3000)) / (0.15 + J), 9);
    expect(d.wheelSpeeds[RL]).toBeCloseTo(d.engineSpeed / (3.6 * 3.6), 9);
    expect(d.wheelSpeeds[FL]).toBe(0); // tahriksiz ön tekerlek etkilenmez
  });

  it('kayma: sabit kapasite C ile motor C/J_m oranında yavaşlar; kilitlenince momentum korunmuş hıza ulaşır', () => {
    const C = 100;
    const p = lossless({ clutch: { maxTorque: C, engagedBelow: 0.15, disengagedAbove: 0.85 } });
    const d = new Drivetrain(p);
    d.setGear(1);
    const w0 = rpm(3000);
    d.engineSpeed = w0;
    const J = reflectedInertia(p, 3.6);
    const tLock = w0 / (C * (1 / 0.15 + 1 / J));
    const nHalf = Math.floor(tLock / 2 / DT);
    for (let i = 0; i < nHalf; i++) d.step(DT, NO_ENGINE, ZERO);
    expect(d.engineSpeed).toBeCloseTo(w0 - (C / 0.15) * nHalf * DT, 8);
    expect(d.clutchTorque).toBeCloseTo(C, 9);
    for (let i = 0; i < 2 * nHalf + 10; i++) d.step(DT, NO_ENGINE, ZERO);
    const wf = (0.15 * w0) / (0.15 + J);
    expect(d.engineSpeed).toBeCloseTo(wf, 8);
    expect(d.inputShaftSpeed).toBeCloseTo(wf, 8);
  });

  it('pedal basılıyken tork iletmez; boşta motor ve tekerlekler bağımsızdır', () => {
    const d = new Drivetrain(lossless());
    d.setGear(2);
    d.wheelSpeeds.set([20, 20, 20, 20]);
    for (let i = 0; i < 240; i++) d.step(DT, { engineDriveTorque: 100, engineFrictionCapacity: 0, clutchPedal: 1 }, ZERO);
    expect(Array.from(d.wheelSpeeds)).toEqual([20, 20, 20, 20]);
    expect(d.engineSpeed).toBeCloseTo((100 / 0.15) * 1, 9);
  });
});

describe('şanzıman', () => {
  it('vites değişimi tekerlek hızlarını korur, giriş milini yeni orana getirir', () => {
    const d = new Drivetrain(lossless());
    d.setGear(3);
    d.wheelSpeeds.set([30, 30, 30, 30]);
    d.setGear(4);
    expect(Array.from(d.wheelSpeeds)).toEqual([30, 30, 30, 30]);
    expect(d.inputShaftSpeed).toBeCloseTo(30 * 3.6 * 1.15, 12);
    d.setGear(0);
    expect(d.inputShaftSpeed).toBeCloseTo(30 * 3.6 * 1.15, 12);
  });

  it('verim, çekişte: tekerleğe η·i·T ulaşır (sabit hızda denge)', () => {
    const base = lossless();
    const p: DrivetrainParams = { ...base, gearbox: { ...base.gearbox, efficiency: 0.9 } };
    const d = new Drivetrain(p);
    d.setGear(3);
    const i = 1.5 * 3.6, T = 100;
    d.engineSpeed = rpm(3000);
    d.wheelSpeeds.set([0, 0, rpm(3000) / i, rpm(3000) / i]);
    const load = -(0.9 * i * T) / 2;
    for (let k = 0; k < 240; k++) d.step(DT, { engineDriveTorque: T, engineFrictionCapacity: 0, clutchPedal: 0 }, [0, 0, load, load]);
    expect(Math.abs(d.engineSpeed / rpm(3000) - 1)).toBeLessThan(1e-9);
  });

  it('verim, motor freninde: motora T ulaşması için tekerlek i·T/η vermeli (sabit hızda denge)', () => {
    const base = lossless();
    const p: DrivetrainParams = { ...base, gearbox: { ...base.gearbox, efficiency: 0.9 } };
    const d = new Drivetrain(p);
    d.setGear(3);
    const i = 1.5 * 3.6, T = -50;
    d.engineSpeed = rpm(3000);
    d.wheelSpeeds.set([0, 0, rpm(3000) / i, rpm(3000) / i]);
    const push = (i * -T) / 0.9 / 2;
    for (let k = 0; k < 240; k++) d.step(DT, { engineDriveTorque: T, engineFrictionCapacity: 0, clutchPedal: 0 }, [0, 0, push, push]);
    expect(Math.abs(d.engineSpeed / rpm(3000) - 1)).toBeLessThan(1e-9);
  });

  it('kayıpsız kilitli sistemde iş = kinetik enerji değişimi (orta nokta hızıyla, 1e-9)', () => {
    const d = new Drivetrain(lossless());
    d.setGear(2);
    d.engineSpeed = rpm(1500);
    d.wheelSpeeds.set([0, 0, rpm(1500) / 7.92, rpm(1500) / 7.92]);
    const E0 = d.kineticEnergy();
    let work = 0;
    for (let k = 0; k < 480; k++) {
      const w0 = d.engineSpeed;
      d.step(DT, { engineDriveTorque: 200, engineFrictionCapacity: 0, clutchPedal: 0 }, ZERO);
      work += 200 * 0.5 * (w0 + d.engineSpeed) * DT;
    }
    expect(Math.abs((d.kineticEnergy() - E0) / work - 1)).toBeLessThan(1e-9);
  });
});

/** Arka eksende sağ tekerlek ağır yüklü, sol serbest: diferansiyel kayar. */
function splitMu(diff: DifferentialParams, engineTorque: number, rightLoad: number): Drivetrain {
  const base = lossless();
  const d = new Drivetrain({ ...base, rearAxle: { ...base.rearAxle!, differential: diff } });
  d.setGear(1);
  d.engineSpeed = rpm(2000);
  const w = rpm(2000) / 12.96;
  d.wheelSpeeds.set([0, 0, w, w]);
  for (let k = 0; k < 24; k++) d.step(DT, { engineDriveTorque: engineTorque, engineFrictionCapacity: 0, clutchPedal: 0 }, [0, 0, 0, rightLoad]);
  return d;
}

describe('diferansiyel', () => {
  it('açık: iki tarafa eşit tork (tek teker patinajı)', () => {
    const d = splitMu({ type: 'open' }, 250, -3000);
    expect(d.wheelSpeeds[RL]!).toBeGreaterThan(d.wheelSpeeds[RR]!);
    expect(Math.abs(d.wheelDriveTorques[RL]! - d.wheelDriveTorques[RR]!) / Math.abs(d.wheelDriveTorques[RL]!)).toBeLessThan(1e-6);
  });

  it('kaynaklı: iki tekerlek her zaman aynı hızda', () => {
    const d = splitMu({ type: 'welded' }, 250, -3000);
    expect(d.wheelSpeeds[RL]).toBeCloseTo(d.wheelSpeeds[RR]!, 10);
  });

  it('LSD çekişte: T_yavaş − T_hızlı = T_ön + k_çekiş·|T_giriş|', () => {
    const lsd = oneWayLsd(0.3, 50);
    const d = splitMu(lsd, 250, -3000);
    expect(d.wheelSpeeds[RL]!).toBeGreaterThan(d.wheelSpeeds[RR]!); // hâlâ kayıyor
    const Tin = 12.96 * d.clutchTorque;
    const diff = d.wheelDriveTorques[RR]! - d.wheelDriveTorques[RL]!;
    expect(diff / (50 + 0.3 * Math.abs(Tin)) - 1).toBeCloseTo(0, 6);
  });

  // Motor freni: motor negatif tork; sol tekerlek dışarıdan çok hızlı döndürülüyor.
  function coast(diff: DifferentialParams): { diff: number; tin: number } {
    const base = lossless();
    const d = new Drivetrain({ ...base, rearAxle: { ...base.rearAxle!, differential: diff } });
    d.setGear(2);
    d.engineSpeed = rpm(4000);
    const w = rpm(4000) / 7.92;
    d.wheelSpeeds.set([0, 0, w, w]);
    for (let k = 0; k < 24; k++) d.step(DT, { engineDriveTorque: -60, engineFrictionCapacity: 0, clutchPedal: 0 }, [0, 0, 3000, 0]);
    expect(d.wheelSpeeds[RL]!).toBeGreaterThan(d.wheelSpeeds[RR]!);
    return { diff: d.wheelDriveTorques[RR]! - d.wheelDriveTorques[RL]!, tin: 7.92 * d.clutchTorque };
  }

  it('1-way motor freninde yalnızca ön yük kadar kilitler', () => {
    const r = coast(oneWayLsd(0.3, 50));
    expect(r.tin).toBeLessThan(0); // gerçekten motor freni yönünde
    expect(r.diff).toBeCloseTo(50, 6);
  });

  it('1.5-way motor freninde yarı katsayı, 2-way tam katsayı ile kilitler', () => {
    const r15 = coast(onePointFiveWayLsd(0.3, 50));
    expect(r15.diff / (50 + 0.15 * Math.abs(r15.tin)) - 1).toBeCloseTo(0, 6);
    const r2 = coast(twoWayLsd(0.3, 50));
    expect(r2.diff / (50 + 0.3 * Math.abs(r2.tin)) - 1).toBeCloseTo(0, 6);
  });

  it('geçersiz LSD katsayısı reddedilir', () => {
    const base = lossless();
    expect(() => new Drivetrain({ ...base, rearAxle: { ...base.rearAxle!, differential: oneWayLsd(1.2) } })).toThrow();
  });
});

describe('çekiş düzenleri', () => {
  it('FWD, RWD’nin aynası: aynı girişte ön tekerlekler aynı hıza ulaşır', () => {
    const r = new Drivetrain(lossless());
    const base = lossless();
    const { rearAxle, ...rest } = base;
    const f = new Drivetrain({ ...rest, layout: 'FWD', frontAxle: rearAxle! });
    for (const d of [r, f]) {
      d.setGear(1);
      d.engineSpeed = rpm(1000);
      for (let k = 0; k < 240; k++) d.step(DT, { engineDriveTorque: 150, engineFrictionCapacity: 0, clutchPedal: 0 }, ZERO);
    }
    expect(f.wheelSpeeds[FL]).toBeCloseTo(r.wheelSpeeds[RL]!, 9);
    expect(f.wheelSpeeds[RL]).toBe(0);
  });

  it('AWD açık orta diferansiyel: tork α : (1 − α) bölünür', () => {
    const base = lossless();
    const axle = { ...base.rearAxle!, carrierInertia: 1e-6, differential: { type: 'welded' } as DifferentialParams };
    const d = new Drivetrain({
      ...base,
      layout: 'AWD',
      gearbox: { ...base.gearbox, outputInertia: 1e-6 },
      frontAxle: axle,
      rearAxle: axle,
      centerDifferential: { frontTorqueFraction: 0.4, differential: { type: 'open' } },
    });
    d.setGear(1);
    d.engineSpeed = rpm(1500);
    for (let k = 0; k < 48; k++) d.step(DT, { engineDriveTorque: 200, engineFrictionCapacity: 0, clutchPedal: 0 }, ZERO);
    const front = d.wheelDriveTorques[FL]! + d.wheelDriveTorques[FR]!;
    const rear = d.wheelDriveTorques[RL]! + d.wheelDriveTorques[RR]!;
    expect(front / (front + rear)).toBeCloseTo(0.4, 4);
    expect(d.wheelSpeeds[FL]!).toBeLessThan(d.wheelSpeeds[RL]!); // eşit atalet, daha az tork
  });

  it('AWD kilitli orta diferansiyel: ön ve arka şaft aynı hızda', () => {
    const base = lossless();
    const d = new Drivetrain({
      ...base,
      layout: 'AWD',
      frontAxle: base.rearAxle!,
      centerDifferential: { frontTorqueFraction: 0.4, differential: { type: 'welded' } },
    });
    d.setGear(1);
    d.engineSpeed = rpm(1500);
    for (let k = 0; k < 48; k++) d.step(DT, { engineDriveTorque: 200, engineFrictionCapacity: 0, clutchPedal: 0 }, [0, 0, -500, -500]);
    const cf = 0.5 * (d.wheelSpeeds[FL]! + d.wheelSpeeds[FR]!), cr = 0.5 * (d.wheelSpeeds[RL]! + d.wheelSpeeds[RR]!);
    expect(cf).toBeCloseTo(cr, 9);
  });
});

// ---------------------------------------------------------------------------
// Motor + aktarma organı (kaymasız araç ataleti ile)
// ---------------------------------------------------------------------------

/**
 * Lastik henüz yok: aracın öteleme ataleti, kaymasız kabulüyle arka
 * tekerleklere eşdeğer dönme ataleti olarak eklenir (m·r²/2 her birine).
 * Bu bir test düzeneğidir, performans iddiası değildir.
 */
function vehicleLike(): Powertrain {
  const m = 1500, r = 0.32, Jv = (m * r * r) / 2;
  return new Powertrain(testEngine(), testDrivetrain({ wheelInertia: [1.2, 1.2, 1.2 + Jv, 1.2 + Jv] }));
}

function drive(pt: Powertrain, seconds: number, ctl: (t: number) => Partial<DriverControls>, dt = DT): void {
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    const c = ctl(i * dt);
    pt.step(dt, { throttle: 0, clutch: 0, gear: 1, ignition: true, starter: false, ...c }, ZERO, ISA_SEA_LEVEL);
  }
}

describe('motor + aktarma organı', () => {
  it('debriyaj aniden bırakılırsa ve gaz yoksa motor stop eder', () => {
    const pt = vehicleLike();
    pt.drivetrain.engineSpeed = rpm(800);
    pt.drivetrain.setGear(1);
    drive(pt, 3, () => ({ clutch: 0 }));
    expect(pt.drivetrain.engineSpeed).toBeLessThan(rpm(150));
    expect(pt.engine.output.fuelCut).toBe('below-min-speed');
  });

  it('gazla ve kademeli debriyajla kalkışta stop etmez, araç hareket eder', () => {
    const pt = vehicleLike();
    pt.drivetrain.engineSpeed = rpm(800);
    let min = Infinity;
    drive(pt, 4, (t) => {
      min = Math.min(min, pt.drivetrain.engineSpeed);
      return { throttle: 0.35, clutch: Math.max(0.15, 0.85 - (0.7 * t) / 2) };
    });
    expect(min).toBeGreaterThan(rpm(600));
    expect(pt.drivetrain.wheelSpeeds[RL]! * 0.32).toBeGreaterThan(3); // > 3 m/s
    expect(Math.abs(pt.drivetrain.engineSpeed - pt.drivetrain.inputShaftSpeed)).toBeLessThan(1e-6); // debriyaj kilitli
  });

  it('zaman adımından bağımsızlık: 240/480/960 Hz’de 3 s tam gaz sonunda hız farkı < %0.1', () => {
    const speeds = [240, 480, 960].map((hz) => {
      const pt = vehicleLike();
      pt.drivetrain.setGear(2);
      pt.drivetrain.engineSpeed = rpm(2000);
      pt.drivetrain.wheelSpeeds.set([0, 0, rpm(2000) / 7.92, rpm(2000) / 7.92]);
      drive(pt, 3, () => ({ throttle: 1, gear: 2 }), 1 / hz);
      return pt.drivetrain.wheelSpeeds[RL]!;
    });
    expect(Math.abs(speeds[0]! / speeds[2]! - 1)).toBeLessThan(1e-3);
    expect(Math.abs(speeds[1]! / speeds[2]! - 1)).toBeLessThan(1e-3);
  });
});
