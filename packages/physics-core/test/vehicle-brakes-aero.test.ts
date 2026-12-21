/**
 * Araç düzeyi fren, ABS, TCS, aerodinamik ve lastik ısısı testleri
 * (sentetik araç, fixtures.ts).
 *
 * Beklenen değerler testten ÖNCE kapalı biçimli bağıntılardan hesaplanır:
 * ideal (tepe sürtünmeli) duruş mesafesi, enerji dengesi, yavaşlama
 * (coast-down) kuvvet dengesi, aerodinamik yükün aks dağılımı (moment
 * dengesi), μ(T) oranı. Toleranslar her testte gerekçelendirildi.
 */
import { describe, expect, it } from 'vitest';
import {
  COMPOUNDS,
  FlatGround,
  PlaneGround,
  SURFACES,
  Vec3,
  Vehicle,
  World,
  createTireForces,
  magicFormula,
  unitScaling,
  airDensity,
  type Ground,
  type SurfaceParams,
  type VehicleControls,
  type VehicleParams,
} from '../src/index.ts';
import { testVehicle } from './fixtures.ts';

const G = 9.80665;

function setup(params: VehicleParams = testVehicle(), ground: Ground = new FlatGround(SURFACES.dryAsphalt), hz = 240): { world: World; veh: Vehicle } {
  const world = new World({ frequency: hz, invariantPolicy: 'throw' });
  const veh = new Vehicle(params, ground);
  veh.attach(world);
  veh.placeOnGround(0, 0, 0);
  return { world, veh };
}

function run(world: World, veh: Vehicle, seconds: number, ctl: (t: number) => Partial<VehicleControls> = () => ({}), each?: (t: number) => boolean | void): void {
  const n = Math.round(seconds / world.dt);
  for (let i = 0; i < n; i++) {
    const t = i * world.dt;
    veh.controls = { throttle: 0, clutch: 0, gear: 0, ignition: false, starter: false, steering: 0, brake: 0, handbrake: 0, ...ctl(t) };
    world.step();
    if (each?.(t + world.dt) === true) return;
  }
}

const speed = (veh: Vehicle): number => Math.hypot(veh.body.linearVelocity.x, veh.body.linearVelocity.y);

function startRolling(veh: Vehicle, v: number, gear: number): void {
  veh.body.linearVelocity.set(v, 0, 0);
  const R = veh.params.tires[2].mf.UNLOADED_RADIUS - 0.012;
  veh.powertrain.drivetrain.wheelSpeeds.fill(v / R);
  veh.controls = { ...veh.controls, gear };
  veh.powertrain.drivetrain.setGear(gear);
  veh.powertrain.drivetrain.engineSpeed = veh.powertrain.drivetrain.inputShaftSpeed;
}

function cruise(veh: Vehicle, target: number, gear: number, steering: (t: number) => number = () => 0) {
  return (t: number): Partial<VehicleControls> => {
    const e = target - speed(veh);
    return { ignition: true, gear, throttle: Math.min(Math.max(0.15 + 0.4 * e, 0), 1), steering: steering(t) };
  };
}

/** Düz frenleme: v0'dan durana kadar mesafe ve süre. */
function stop(params: VehicleParams, v0: number, pedal: number, opts: { abs?: boolean; hz?: number; steering?: number; surface?: SurfaceParams } = {}) {
  const { world, veh } = setup(params, new FlatGround(opts.surface ?? SURFACES.dryAsphalt), opts.hz ?? 240);
  if (veh.abs) veh.abs.enabled = opts.abs ?? true;
  run(world, veh, 1);
  startRolling(veh, v0, 0);
  run(world, veh, 0.3);
  const x0 = veh.body.position.x, y0 = veh.body.position.y;
  const vStart = speed(veh);
  let t = 0, minFrontWheel = Infinity, frontSignFlips = 0, prevW = 0, maxPitch = 0, yaw0 = veh.attitude({ roll: 0, pitch: 0, yaw: 0 }).yaw;
  const att = { roll: 0, pitch: 0, yaw: 0 };
  run(world, veh, 20, () => ({ brake: pedal, steering: opts.steering ?? 0 }), (tt) => {
    t = tt;
    const w = veh.powertrain.drivetrain.wheelSpeeds[0]!;
    if (speed(veh) > 3) {
      minFrontWheel = Math.min(minFrontWheel, w);
      if (prevW !== 0 && Math.sign(w) !== Math.sign(prevW) && Math.abs(w) > 1e-3) frontSignFlips++;
    }
    prevW = w;
    maxPitch = Math.max(maxPitch, veh.attitude(att).pitch);
    return veh.body.linearVelocity.x < 0.05;
  });
  return {
    veh, world, vStart, time: t, maxPitch,
    distance: Math.hypot(veh.body.position.x - x0, veh.body.position.y - y0),
    heading: veh.attitude(att).yaw - yaw0,
    minFrontWheel, frontSignFlips,
  };
}

/** Statik yükte lastiğin boyuna tepe sürtünme katsayısı (MF taraması). */
function peakMuX(params: VehicleParams, Fz: number): number {
  const out = createTireForces();
  let best = 0;
  for (let k = 0; k <= 0.4; k += 0.002) best = Math.max(best, Math.abs(magicFormula(params.tires[0].mf, unitScaling(), -k, 0, 0, Fz, 220e3, out).Fx) / Fz);
  return best;
}

describe('fren: düz duruş', () => {
  it('ABS ile 100→0: ideal (her tekerlek tepe μ’de, dinamik yük) mesafeye %85..%101 verim; kilitli frenden kısa', () => {
    const p = testVehicle();
    const v0 = 100 / 3.6;
    const abs = stop(p, v0, 1);
    const locked = stop(p, v0, 1, { abs: false });
    // İdeal yavaşlama a*: her tekerlek kendi dinamik yükündeki tepe μ ile.
    // Yük aktarımı a'ya bağlı olduğundan sabit nokta yinelemesi.
    const m = p.massProperties.mass, h = p.massProperties.centerOfMass.z, L = 2.7;
    const Ff0 = (m * G * 0.52) / 2, Fr0 = (m * G * 0.48) / 2;
    let a = 9;
    for (let i = 0; i < 50; i++) {
      const dF = (m * a * h) / L / 2;
      a = (2 * (Ff0 + dF) * peakMuX(p, Ff0 + dF) + 2 * (Fr0 - dF) * peakMuX(p, Fr0 - dF)) / m;
    }
    // Aero ve yuvarlanma direnci küçük katkıdır (≈ %2); ideal mesafe yalnızca lastikten.
    const ideal = abs.vStart ** 2 / (2 * a);
    const efficiency = ideal / abs.distance;
    expect(efficiency).toBeGreaterThan(0.85);
    expect(efficiency).toBeLessThan(1.01);
    expect(abs.distance).toBeLessThan(locked.distance);
    // ABS tekerleği kilitlenmeye bırakmaz (3 m/s üstünde).
    expect(abs.minFrontWheel).toBeGreaterThan(0.5 * (3 / 0.31));
  });

  it('ABS’siz tam fren: ön tekerlekler kilitlenir, işaret değiştirmez (titreşim yok); durunca kısa geri sallanır, sonra kımıldamaz', () => {
    const r = stop(testVehicle(), 25, 1, { abs: false });
    expect(Math.abs(r.minFrontWheel)).toBeLessThan(1e-3);
    expect(r.frontSignFlips).toBe(0);
    // Durunca karkas sapması (F/C_Fx ≈ 1 cm) ve burun dalışı boşalır: araç
    // birkaç cm geri sallanır (gerçek araçta da). Sınır 4 cm: ölçülen ≈ 3 cm.
    // Bu sallanma sönümlenir; 2 s sonra araç durmuş kalır (sürünme yok).
    const x0 = r.veh.body.position.x;
    let minDx = 0, maxDx = 0, lateV = 0;
    run(r.world, r.veh, 3, () => ({ brake: 1 }), (t) => {
      const dx = r.veh.body.position.x - x0;
      minDx = Math.min(minDx, dx); maxDx = Math.max(maxDx, dx);
      if (t > 2) lateV = Math.max(lateV, speed(r.veh));
    });
    expect(minDx).toBeGreaterThan(-0.04);
    expect(maxDx).toBeLessThan(0.01);
    expect(lateV).toBeLessThan(1e-3);
  });

  it('direksiyon: ABS ile frenlerken araç döner; kilitli ön tekerlekle neredeyse dönmez', () => {
    const p = testVehicle();
    const withAbs = stop(p, 25, 1, { steering: 1.5 });
    const noAbs = stop(p, 25, 1, { abs: false, steering: 1.5 });
    expect(withAbs.heading).toBeGreaterThan(0.1);
    expect(Math.abs(noAbs.heading)).toBeLessThan(0.3 * withAbs.heading);
  });

  it('frenlemede burun dalar (pitch > 0, ön sıkışır); ön anti-dive açısı büyüdükçe dalış azalır', () => {
    const base = testVehicle();
    const dive = (anti: number): { pitch: number; qf: number } => {
      const corners = base.corners.map((c, i) => (i < 2 ? { ...c, geometry: { ...c.geometry, antiPitchAngle: anti } } : c)) as unknown as VehicleParams['corners'];
      const { world, veh } = setup({ ...base, corners, abs: null });
      run(world, veh, 1);
      startRolling(veh, 25, 0);
      run(world, veh, 0.3);
      const q0 = veh.corners[0]!.q;
      run(world, veh, 0.8, () => ({ brake: 0.25 }));
      return { pitch: veh.attitude({ roll: 0, pitch: 0, yaw: 0 }).pitch, qf: veh.corners[0]!.q - q0 };
    };
    const low = dive(0), high = dive(0.25);
    expect(low.pitch).toBeGreaterThan(0);
    expect(low.qf).toBeGreaterThan(0);
    expect(high.qf).toBeLessThan(0.8 * low.qf);
  });

  it('240/480/960 Hz: kilitli frende duruş mesafesi %0.5, ABS’li frende %5 içinde', () => {
    const p = testVehicle();
    const lk = [240, 480, 960].map((hz) => stop(p, 25, 1, { abs: false, hz }).distance);
    const ab = [240, 480, 960].map((hz) => stop(p, 25, 1, { hz }).distance);
    expect(Math.abs(lk[0]! / lk[2]! - 1)).toBeLessThan(0.005);
    expect(Math.abs(lk[1]! / lk[2]! - 1)).toBeLessThan(0.005);
    // ABS'li fark ölçülen ≈ %3.7 (240: 29.9 m, 960: 31.0 m). ABS'siz araç
    // %0.2 içinde yakınsıyor; fark 120 Hz örneklemeli ABS çevrimi ile lastiğin
    // etkileşiminden geliyor ve kök nedeni bulunmadı (Aşama 4 raporu,
    // bilinen sorunlar). Sınır kullanıcı kararıyla %3'ten %5'e çekildi.
    expect(Math.abs(ab[0]! / ab[2]! - 1)).toBeLessThan(0.05);
  });
});

describe('fren: enerji, ısı, fade, el freni', () => {
  it('enerji dengesi: başlangıç kinetik enerjisi = fren + yuvarlanma + lastik kayması + aero kayıpları (±%2)', () => {
    const { world, veh } = setup();
    run(world, veh, 1);
    startRolling(veh, 25, 0);
    run(world, veh, 0.5);
    const E0 = veh.kineticEnergy();
    const b0 = veh.brakes.energy.reduce((s, e) => s + e, 0);
    let losses = 0;
    run(world, veh, 15, () => ({ brake: 0.3 }), () => {
      const dt = world.dt;
      for (let i = 0; i < 4; i++) {
        const c = veh.corners[i]!;
        const w = Math.abs(veh.powertrain.drivetrain.wheelSpeeds[i]!);
        losses += (Math.abs(c.rollingResistanceTorque) * w + c.slipPower) * dt;
      }
      losses += veh.aeroState.drag * veh.aeroState.airspeed * dt;
      return speed(veh) < 0.02;
    });
    const brake = veh.brakes.energy.reduce((s, e) => s + e, 0) - b0;
    expect(brake / E0).toBeGreaterThan(0.85);
    expect(Math.abs((brake + losses) / E0 - 1)).toBeLessThan(0.02);
    // Ön diskler ısındı: ΔT ≈ E_disk / (m·c) (soğuma birkaç saniyede ihmal edilebilir: ±%3).
    const dT = veh.brakes.discTemperature[0]! - 288.15;
    expect(Math.abs(dT / (veh.brakes.energy[0]! / (9 * 460)) - 1)).toBeLessThan(0.03);
  });

  it('fade: sıcak diskte (950 K) aynı pedalda fren yavaşlaması μ(T) oranında düşer (±%5)', () => {
    const decel = (T: number): number => {
      const { world, veh } = setup(testVehicle({ abs: null }));
      run(world, veh, 1);
      startRolling(veh, 25, 0);
      run(world, veh, 0.3);
      veh.brakes.discTemperature.fill(T);
      run(world, veh, 0.25, () => ({ brake: 0.2 }));
      const v1 = speed(veh);
      run(world, veh, 0.4, () => ({ brake: 0.2 }));
      return (v1 - speed(veh)) / 0.4;
    };
    const coast = (() => {
      const { world, veh } = setup();
      run(world, veh, 1);
      startRolling(veh, 25, 0);
      run(world, veh, 0.55);
      const v1 = speed(veh);
      run(world, veh, 0.4);
      return (v1 - speed(veh)) / 0.4;
    })();
    const cold = decel(300), hot = decel(950);
    // μ(300 K) = 0.3635, μ(950 K) = 0.2384 (fixture tablosu, doğrusal ara değer).
    const ratio = (hot - coast) / (cold - coast);
    expect(Math.abs(ratio / (0.2384 / 0.3635) - 1)).toBeLessThan(0.05);
  });

  it('el freni %15 eğimde aracı tutar (5 s’de < 1 mm kayma)', () => {
    const { world, veh } = setup(testVehicle(), new PlaneGround(SURFACES.dryAsphalt, 0.15));
    run(world, veh, 2, () => ({ handbrake: 1 }));
    const x0 = veh.body.position.x;
    run(world, veh, 5, () => ({ handbrake: 1 }));
    expect(Math.abs(veh.body.position.x - x0)).toBeLessThan(1e-3);
  });

  it('el freni olmadan aynı eğimde araç geri kayar (karşı örnek)', () => {
    const { world, veh } = setup(testVehicle(), new PlaneGround(SURFACES.dryAsphalt, 0.15));
    run(world, veh, 3);
    expect(Math.abs(veh.body.linearVelocity.x)).toBeGreaterThan(0.5);
  });
});

describe('TCS', () => {
  it('ıslak zeminde tam gaz kalkış: TCS arka kaymayı sınırlar ve kalkışı yavaşlatmaz', () => {
    const launch = (tcs: boolean) => {
      const { world, veh } = setup(testVehicle(), new FlatGround(SURFACES.wetAsphalt));
      if (veh.tcs) veh.tcs.enabled = tcs;
      run(world, veh, 1);
      // Debriyaj basılıyken marşla motoru çalıştır, sonra 0.6 gazla devir al.
      run(world, veh, 1.0, (t) => ({ ignition: true, starter: t < 0.5, gear: 1, clutch: 1, throttle: t < 0.5 ? 0 : 0.6 }));
      let slipSum = 0, n = 0;
      run(world, veh, 3, (t) => ({ ignition: true, gear: 1, throttle: 1, clutch: Math.max(1 - t / 0.4, 0) }), (t) => {
        if (t > 1) {
          const v = Math.max(speed(veh), 2);
          const wr = 0.5 * (veh.powertrain.drivetrain.wheelSpeeds[2]! * veh.corners[2]!.effectiveRadius + veh.powertrain.drivetrain.wheelSpeeds[3]! * veh.corners[3]!.effectiveRadius);
          slipSum += (wr - speed(veh)) / v;
          n++;
        }
      });
      return { slip: slipSum / n, v: speed(veh) };
    };
    const off = launch(false), on = launch(true);
    expect(off.slip).toBeGreaterThan(0.4);
    expect(on.slip).toBeLessThan(0.25);
    expect(on.slip).toBeGreaterThan(0);
    expect(on.v).toBeGreaterThan(0.95 * off.v);
  });
});

describe('aerodinamik', () => {
  it('serbest yavaşlama (coast-down): a = (½ρC_xA v² + Σf·Fz)/(m + J_eşd/R²) (±%2)', () => {
    const base = testVehicle();
    const gb = { ...base.drivetrain.gearbox, dragTorque: 0, viscousDrag: 0 };
    const p = testVehicle({ drivetrain: { ...base.drivetrain, gearbox: gb } });
    const { world, veh } = setup(p);
    run(world, veh, 1);
    startRolling(veh, 40, 0);
    run(world, veh, 0.5);
    const v1 = speed(veh);
    // Yarım pencerede ölçülen yükler ve yarıçap.
    let Frr = 0, R = 0, vMid = 0;
    run(world, veh, 0.25);
    vMid = speed(veh);
    for (let i = 0; i < 4; i++) {
      const c = veh.corners[i]!;
      Frr += veh.tires[i]!.rollingResistanceCoefficient(c.vx, SURFACES.dryAsphalt.rollingResistance) * c.Fz;
      R += c.effectiveRadius / 4;
    }
    run(world, veh, 0.25);
    const a = (v1 - speed(veh)) / 0.5;
    const rho = airDensity(101325, 288.15);
    const D = 0.5 * rho * 0.66 * vMid * vMid;
    // Boşta: tekerlekler + diferansiyel kafesi + kutu çıkış mili (son oran² ile).
    const J = 2 * 1.1 + 2 * 1.2 + 0.05 + 0.03 * 3.6 ** 2;
    const expected = (D + Frr) / (p.massProperties.mass + J / (R * R));
    expect(Math.abs(a / expected - 1)).toBeLessThan(0.02);
    expect(veh.aeroState.drag).toBeGreaterThan(0);
  });

  it('bastırma aks yükü: ΔFz_ön = F_ön − ΣD·z/L, ΔFz_arka = F_arka + ΣD·z/L (moment dengesi, ±%4)', () => {
    const base = testVehicle();
    const aero = {
      elements: [
        ...base.aero.elements,
        { name: 'arka kanat', position: new Vec3(-0.3, 0, 1.1), dragArea: 0.12, downforceArea: 1.2, sideForceSlopeArea: 0, groundEffect: null },
        { name: 'ön splitter', position: new Vec3(3.3, 0, 0.15), dragArea: 0.02, downforceArea: 0.5, sideForceSlopeArea: 0, groundEffect: null },
      ],
    };
    const p = testVehicle({ aero });
    const { world, veh } = setup(p);
    run(world, veh, 1);
    const sf = veh.corners[0]!.Fz + veh.corners[1]!.Fz, sr = veh.corners[2]!.Fz + veh.corners[3]!.Fz;
    startRolling(veh, 40, 5);
    let F = 0, R = 0, D = 0, Dz = 0, Df = 0, Dr = 0, n = 0;
    run(world, veh, 5, cruise(veh, 40, 5), (t) => {
      if (t < 4) return;
      const c = veh.corners;
      F += c[0]!.Fz + c[1]!.Fz - sf;
      R += c[2]!.Fz + c[3]!.Fz - sr;
      Df += veh.aeroState.downforceFront;
      Dr += veh.aeroState.downforceRear;
      D += veh.aeroState.downforce;
      n++;
    });
    // Sürüklenme momenti: Σ D_e·z_e (elemanların referans yükseklikleri; q = ½ρv²).
    const q = 0.5 * airDensity(101325, 288.15) * speed(veh) ** 2;
    for (const e of aero.elements) Dz += q * e.dragArea * e.position.z;
    F /= n; R /= n; D /= n; Df /= n; Dr /= n;
    const L = 2.7;
    expect(D).toBeGreaterThan(1500);
    expect(Math.abs(F - (Df - Dz / L))).toBeLessThan(0.04 * D);
    expect(Math.abs(R - (Dr + Dz / L))).toBeLessThan(0.04 * D);
  });

  it('bastırma yüksek hızda ulaşılabilen yanal ivmeyi artırır', () => {
    const maxAy = (params: VehicleParams): number => {
      const { world, veh } = setup(params);
      run(world, veh, 1);
      startRolling(veh, 32, 4);
      let best = 0;
      // Direksiyon yavaşça artırılır; tepe yanal ivme ≈ 6–7 s'de (ön aks doyumu)
      // görülür, sonra düşer. 9 s: iki araç da tepesini geçmiş olur.
      run(world, veh, 9, cruise(veh, 32, 4, (t) => Math.min(t * 0.25, 2.2)), () => { best = Math.max(best, speed(veh) * veh.body.angularVelocity.z); });
      return best;
    };
    const base = testVehicle();
    const wing = testVehicle({
      aero: {
        elements: [
          ...base.aero.elements,
          { name: 'arka kanat', position: new Vec3(-0.3, 0, 1.1), dragArea: 0.12, downforceArea: 1.2, sideForceSlopeArea: 0, groundEffect: null },
          { name: 'ön splitter', position: new Vec3(3.3, 0, 0.15), dragArea: 0.02, downforceArea: 0.5, sideForceSlopeArea: 0, groundEffect: null },
        ],
      },
    });
    const a0 = maxAy(base), a1 = maxAy(wing);
    // ≈ 1070 N bastırma (≈ %7 ağırlık); yük duyarlılığıyla kazanç bunun altında.
    expect(a1 / a0).toBeGreaterThan(1.02);
    expect(a1 / a0).toBeLessThan(1.1);
  });

  it('yan rüzgâr: araç rüzgâr yönünde sürüklenir, yan kuvvet rüzgâr yönünde, sapma kararlı kalır', () => {
    const { world, veh } = setup();
    run(world, veh, 1);
    startRolling(veh, 30, 4);
    veh.wind = { velocity: { x: 0, y: 15, z: 0 }, gustAmplitude: 0, gustFrequency: 0 };
    let side0 = 0;
    run(world, veh, 3, cruise(veh, 30, 4), (t) => { if (side0 === 0 && t > 0.05) side0 = veh.aeroState.side; });
    expect(side0).toBeGreaterThan(0);
    expect(veh.body.position.y).toBeGreaterThan(0.1);
    expect(Math.abs(veh.body.angularVelocity.z)).toBeLessThan(0.1);
  });
});

describe('lastik ısısı', () => {
  it('soğuk (288 K) slick sıcak slickten az tutar; virajda kayma lastiği ısıtır', () => {
    const slick = testVehicle({ compounds: [COMPOUNDS.slick, COMPOUNDS.slick, COMPOUNDS.slick, COMPOUNDS.slick] });
    const maxAy = (cold: boolean): { ay: number; heat: number } => {
      const { world, veh } = setup(slick);
      if (cold) veh.setTireTemperatures(288);
      run(world, veh, 1);
      const T0 = veh.corners[0]!.tireTemperature;
      startRolling(veh, 18, 3);
      let best = 0;
      run(world, veh, 6, cruise(veh, 18, 3, (t) => Math.min(t * 0.6, 3)), () => { best = Math.max(best, speed(veh) * veh.body.angularVelocity.z); });
      return { ay: best, heat: veh.corners[1]!.tireTemperature - T0 };
    };
    const cold = maxAy(true), warm = maxAy(false);
    expect(cold.ay / warm.ay).toBeLessThan(0.95);
    expect(cold.heat).toBeGreaterThan(2);
  });
});
