/**
 * Araç dinamiği testleri (sentetik araç, fixtures.ts).
 *
 * Beklenen değerler analitik bağıntılardan, testten ÖNCE hesaplanır:
 * statik denge, moment dengesi (yük aktarımı), yuvarlanma gradyanı,
 * doğrusal tek iz (bisiklet) modeli, eğimde serbest yuvarlanma,
 * momentum korunumu. Toleranslar her testte gerekçelendirildi.
 */
import { describe, expect, it } from 'vitest';
import {
  COMPOUNDS,
  FlatGround,
  FunctionGround,
  PlaneGround,
  SURFACES,
  Vec3,
  Vehicle,
  World,
  magicFormula,
  roadWheelAngles,
  sprungMassProperties,
  travelAxis,
  unitScaling,
  wheelRate,
  verticalStiffness,
  createTireForces,
  type Ground,
  type SurfaceParams,
  type VehicleControls,
  type VehicleParams,
} from '../src/index.ts';
import { rpm, testVehicle } from './fixtures.ts';

const G = 9.80665;
const NO_AERO = { elements: [] };

function setup(params: VehicleParams = testVehicle(), ground: Ground = new FlatGround(SURFACES.dryAsphalt), hz = 240): { world: World; veh: Vehicle } {
  const world = new World({ frequency: hz, invariantPolicy: 'throw' });
  const veh = new Vehicle(params, ground);
  veh.attach(world);
  veh.placeOnGround(0, 0, 0);
  return { world, veh };
}

function run(world: World, veh: Vehicle, seconds: number, ctl: (t: number) => Partial<VehicleControls> = () => ({}), each?: (t: number) => void): void {
  const n = Math.round(seconds / world.dt);
  for (let i = 0; i < n; i++) {
    const t = i * world.dt;
    veh.controls = { throttle: 0, clutch: 0, gear: 0, ignition: false, starter: false, steering: 0, brake: 0, handbrake: 0, ...ctl(t) };
    world.step();
    each?.(t + world.dt);
  }
}

const sumFz = (veh: Vehicle): number => veh.corners.reduce((s, c) => s + c.Fz, 0);
const speed = (veh: Vehicle): number => Math.hypot(veh.body.linearVelocity.x, veh.body.linearVelocity.y);

/**
 * Sistemin (asılı gövde + askısız noktasal kütleler + dönen parçalar)
 * doğrusal momentumu ve sistem kütle merkezine göre açısal momentumu,
 * güncel durumdan (köşe pozları yeniden hesaplanarak).
 */
function systemMomenta(veh: Vehicle): { p: Vec3; L: Vec3 } {
  veh.updateCornerPoses();
  const b = veh.body;
  const pts: Array<{ m: number; x: Vec3; v: Vec3 }> = [{ m: b.mass, x: b.position.clone(), v: b.linearVelocity.clone() }];
  const s = new Vec3();
  veh.params.corners.forEach((c, i) => {
    const x = veh.corners[i]!.hubPosition.clone();
    const v = new Vec3().crossVectors(b.angularVelocity, new Vec3().subVectors(x, b.position)).add(b.linearVelocity);
    b.vectorToWorld(travelAxis(c.geometry, s), s);
    v.addScaled(s, veh.corners[i]!.qDot);
    pts.push({ m: c.unsprungMass, x, v });
  });
  const p = new Vec3(), X = new Vec3();
  let m = 0;
  for (const q of pts) { p.addScaled(q.v, q.m); X.addScaled(q.x, q.m); m += q.m; }
  X.scale(1 / m);
  const L = b.angularMomentum.clone();
  for (const q of pts) L.add(new Vec3().crossVectors(new Vec3().subVectors(q.x, X), q.v).scale(q.m));
  // Dönen parçalar: J·(ω·eksen + bağıl hız)·eksen
  const d = veh.powertrain.drivetrain;
  const sys = d.system;
  const ud = new Float64Array(sys.n);
  d.writeVelocities(ud, 0);
  const ax = new Vec3();
  for (const r of sys.rotors) {
    if (r.axis === 'engine') { const e = veh.params.engineAxis.clone(); e.normalize(); b.vectorToWorld(e, ax); }
    else if (r.axis === 'axle') b.vectorToWorld(new Vec3(0, 1, 0), ax);
    else ax.copy(veh.corners[r.axis]!.axle);
    let rel = 0;
    for (let j = 0; j < sys.n; j++) rel += r.row[j]! * ud[j]!;
    L.addScaled(ax, r.inertia * (ax.dot(b.angularVelocity) + rel));
  }
  return { p, L };
}

describe('statik denge', () => {
  it('düz zeminde: ΣFz = m·g, aks yükleri kütle merkezinden, araç durgun ve kaymıyor', () => {
    const { world, veh } = setup();
    run(world, veh, 5);
    const p = veh.params;
    const m = p.massProperties.mass;
    expect(sumFz(veh) / (m * G)).toBeCloseTo(1, 6);
    const L = p.corners[0].geometry.hubPosition.x - p.corners[2].geometry.hubPosition.x;
    const frontExpected = (m * G * (p.massProperties.centerOfMass.x - p.corners[2].geometry.hubPosition.x)) / L;
    const front = veh.corners[0]!.Fz + veh.corners[1]!.Fz;
    // Tolerans %0.5: eğik süspansiyon doğrultuları ve göbek yüksekliği
    // farkı, ideal iki aks statiğinden küçük sapma yaratır.
    expect(Math.abs(front / frontExpected - 1)).toBeLessThan(0.005);
    expect(speed(veh)).toBeLessThan(1e-5);
    const x0 = veh.body.position.clone();
    run(world, veh, 10);
    expect(veh.body.position.distanceTo(x0)).toBeLessThan(1e-4);
    // Sıkışma, statik ön yük hesabıyla tasarım konumuna yakın (±5 mm).
    for (const c of veh.corners) expect(Math.abs(c.q)).toBeLessThan(0.005);
  });

  it('asılı kütle özellikleri: askısız kütleler geri eklenince toplam kütle merkezi elde edilir', () => {
    const p = testVehicle();
    const s = sprungMassProperties(p);
    const c = s.centerOfMass.clone().scale(s.mass);
    let m = s.mass;
    for (const k of p.corners) { c.addScaled(k.geometry.hubPosition, k.unsprungMass); m += k.unsprungMass; }
    c.scale(1 / m);
    expect(m).toBeCloseTo(p.massProperties.mass, 9);
    expect(c.distanceTo(p.massProperties.centerOfMass)).toBeLessThan(1e-12);
  });

  it('%15 yan eğimde (motor kapalı, boşta) yanal kaymıyor: 10 s’de < 2 mm', () => {
    const { world, veh } = setup(testVehicle(), new PlaneGround(SURFACES.dryAsphalt, 0, 0.15));
    run(world, veh, 3);
    const y0 = veh.body.position.y;
    run(world, veh, 10);
    expect(Math.abs(veh.body.position.y - y0)).toBeLessThan(0.002);
  });

  it('%5 boyuna eğimde boşta serbest yuvarlanma: ivme = g·(sinθ − f·cosθ)·m/(m + ΣJ/R²) (±%3)', () => {
    // Hıza bağlı yuvarlanma direnci kapatıldı (QSY3 = 0) — analitik ifade sabit f kullanır.
    const base = testVehicle();
    const tire = { ...base.tires[0], rollingResistance: { ...base.tires[0].rollingResistance, QSY3: 0 } };
    const p: VehicleParams = { ...base, tires: [tire, tire, tire, tire] };
    const { world, veh } = setup(p, new PlaneGround(SURFACES.dryAsphalt, -0.05));
    run(world, veh, 1);
    const v1 = speed(veh);
    run(world, veh, 3);
    const a = (speed(veh) - v1) / 3;
    const th = Math.atan(0.05);
    const f = tire.rollingResistance.QSY1;
    // Dönen ataletin eşdeğer kütlesi (boşta: tekerlekler + taşıyıcı/çıkış mili + giriş mili değil).
    const R = tire.mf.UNLOADED_RADIUS - 0.015;
    let J = p.corners.reduce((s, c) => s + c.spinInertia, 0);
    J += p.drivetrain.rearAxle!.carrierInertia / 1; // taşıyıcı: tekerlek ortalamasıyla döner
    J += p.drivetrain.gearbox.outputInertia * p.drivetrain.rearAxle!.finalDriveRatio ** 2;
    const m = p.massProperties.mass;
    const expected = G * (Math.sin(th) - f * Math.cos(th)) * m / (m + J / (R * R));
    expect(Math.abs(a / expected - 1)).toBeLessThan(0.03);
  });
});

describe('dikey dinamik', () => {
  it('düşme: 0.3 m’den bırakılan araç durulur; biraz yuvarlanınca statik yüksekliğe döner (±1 mm)', () => {
    const { world, veh } = setup();
    run(world, veh, 3);
    const zStatic = veh.body.position.z;
    veh.body.position.z += 0.3;
    veh.body.updateDerived();
    let maxFz = 0;
    run(world, veh, 6, () => ({}), () => { for (const c of veh.corners) maxFz = Math.max(maxFz, c.Fz); });
    // 0.3 m düşüş: ~2.4 m/s çarpma; tepe yük statik yükün birkaç katı, tampon devrede.
    expect(maxFz).toBeGreaterThan(2 * 3700);
    expect(maxFz).toBeLessThan(15 * 3700);
    expect(speed(veh)).toBeLessThan(1e-4);
    expect(Math.abs(veh.body.linearVelocity.z)).toBeLessThan(1e-4);
    // Durgun lastik, inişte eğik süspansiyon doğrultusunun yarattığı iz
    // genişliği değişimini yanal karkas yayıyla tutar: gövde birkaç mm yukarıda
    // kalabilir (gerçek araçlarda da: ayar ölçümünden önce araç yuvarlatılır).
    // Yuvarlanınca karkas gerilimi gevşeme boyuyla boşalmalı.
    expect(Math.abs(veh.body.position.z - zStatic)).toBeLessThan(0.01);
    startRolling(veh, 1.5, 0);
    run(world, veh, 20); // 1.5 m/s'den yuvarlanma direnciyle duruş ≈ 14 s
    expect(speed(veh)).toBeLessThan(1e-3);
    expect(Math.abs(veh.body.position.z - zStatic)).toBeLessThan(1e-3);
  });

  it('havada: doğrusal momentum yalnızca yerçekimiyle değişir, açısal momentum korunur; hata birinci dereceden yakınsar', () => {
    const errors = [240, 480].map((hz) => {
      // Aerodinamik dış kuvvettir; korunum denetimi için kapalı.
      const { world, veh } = setup(testVehicle({ aero: NO_AERO }), new FlatGround(SURFACES.dryAsphalt), hz);
      veh.body.position.z += 2; // zeminden uzak: temas yok
      veh.body.updateDerived();
      veh.body.linearVelocity.set(10, 2, 5);
      veh.body.setAngularVelocity(new Vec3(0.3, -0.5, 1.2));
      veh.powertrain.drivetrain.wheelSpeeds.set([30, 31, 32, 33]);
      const m0 = systemMomenta(veh);
      run(world, veh, 0.5);
      const m1 = systemMomenta(veh);
      for (const c of veh.corners) expect(c.inContact).toBe(false);
      const m = veh.params.massProperties.mass;
      const pExp = m0.p.clone().addScaled(new Vec3(0, 0, -G), m * 0.5);
      return { p: m1.p.distanceTo(pExp) / m0.p.length(), L: m1.L.distanceTo(m0.L) / m0.L.length() };
    });
    // Açık (adım başı) merkezcil/Coriolis terimleri: hata O(dt).
    expect(errors[0]!.p).toBeLessThan(5e-5);
    expect(errors[0]!.L).toBeLessThan(5e-3);
    expect(errors[0]!.p / errors[1]!.p).toBeGreaterThan(1.7);
    expect(errors[0]!.L / errors[1]!.L).toBeGreaterThan(1.7);
  });

  it('salınım frekansı: sönümsüz araçta gövde düşey frekansı, seri yay oranlarından bounce/pitch modeline yakın (±%5)', () => {
    const base = testVehicle();
    const corners = base.corners.map((c) => ({ ...c, damper: { ...c.damper, bumpSlow: 0, bumpFast: 0, reboundSlow: 0, reboundFast: 0 } })) as unknown as VehicleParams['corners'];
    const p: VehicleParams = { ...base, corners, antiRollBars: { front: 0, rear: 0 } };
    const { world, veh } = setup(p);
    run(world, veh, 0.5);
    const zEq = veh.body.position.z;
    veh.body.linearVelocity.z += 0.05;
    const crossings: number[] = [];
    let prev = veh.body.position.z - zEq;
    run(world, veh, 5, () => ({}), (t) => {
      const z = veh.body.position.z - zEq;
      if (prev < 0 && z >= 0) crossings.push(t);
      prev = z;
    });
    const fMeasured = (crossings.length - 1) / (crossings.at(-1)! - crossings[0]!);
    // 2 serbestlik dereceli bounce/pitch modeli (asılı kütle, seri yay oranları).
    const sp = sprungMassProperties(p);
    const kr = (i: number): number => {
      const kw = wheelRate(p.corners[i]!), kt = verticalStiffness(p.tires[i]!, p.tirePressures[i]!);
      return (kw * kt) / (kw + kt);
    };
    const kf = kr(0) + kr(1), krr = kr(2) + kr(3);
    const a = p.corners[0].geometry.hubPosition.x - sp.centerOfMass.x, b = sp.centerOfMass.x - p.corners[2].geometry.hubPosition.x;
    const m = sp.mass, I = sp.inertia.get(1, 1);
    const k11 = (kf + krr) / m, k12 = (krr * b - kf * a) / m, k21 = (krr * b - kf * a) / I, k22 = (kf * a * a + krr * b * b) / I;
    const tr = k11 + k22, det = k11 * k22 - k12 * k21;
    const w1 = Math.sqrt(tr / 2 - Math.sqrt((tr * tr) / 4 - det)), w2 = Math.sqrt(tr / 2 + Math.sqrt((tr * tr) / 4 - det));
    const f1 = w1 / (2 * Math.PI), f2 = w2 / (2 * Math.PI);
    const closest = Math.abs(fMeasured - f1) < Math.abs(fMeasured - f2) ? f1 : f2;
    expect(Math.abs(fMeasured / closest - 1)).toBeLessThan(0.05);
    expect(fMeasured).toBeGreaterThan(0.8);
    expect(fMeasured).toBeLessThan(2.5);
  });
});

// ---------------------------------------------------------------------------
// Sürüş senaryoları
// ---------------------------------------------------------------------------

/** Hızı (m/s) verilen vitesle oransal gaz kontrolüyle tutan sürücü. */
function cruise(veh: Vehicle, target: number, gear: number, steering: (t: number) => number) {
  return (t: number): Partial<VehicleControls> => {
    const e = target - speed(veh);
    return { ignition: true, gear, throttle: Math.min(Math.max(0.15 + 0.4 * e, 0), 1), steering: steering(t) };
  };
}

function startRolling(veh: Vehicle, v: number, gear: number): void {
  const b = veh.body;
  b.linearVelocity.set(v, 0, 0);
  const R = veh.params.tires[2].mf.UNLOADED_RADIUS - 0.012;
  veh.powertrain.drivetrain.wheelSpeeds.fill(v / R);
  veh.controls = { ...veh.controls, gear };
  veh.powertrain.drivetrain.setGear(gear);
  veh.powertrain.drivetrain.engineSpeed = veh.powertrain.drivetrain.inputShaftSpeed;
}

describe('ağırlık aktarımı ve gövde hareketleri', () => {
  it('sabit virajda yanal yük aktarımı: ΣΔFz·t/2 ≈ m·a_y·h; tam moment dengesi (yuvarlanma kayması + jiroskopik) ±%3', () => {
    const { world, veh } = setup();
    run(world, veh, 1);
    startRolling(veh, 20, 3);
    run(world, veh, 8, cruise(veh, 20, 3, () => 0.8));
    const p = veh.params;
    const b = veh.body;
    const ay = speed(veh) * b.angularVelocity.z; // kararlı durumda a_y ≈ V·r
    expect(ay / G).toBeGreaterThan(0.3);
    const c = veh.corners;
    const tf = p.corners[0].geometry.hubPosition.y * 2, tr = p.corners[2].geometry.hubPosition.y * 2;
    const moment = ((c[1]!.Fz - c[0]!.Fz) * tf) / 2 + ((c[3]!.Fz - c[2]!.Fz) * tr) / 2;
    const m = p.massProperties.mass, h = p.massProperties.centerOfMass.z;
    // Basit iki boyutlu formül: gövde yatınca kütle merkezinin dışa kayması
    // (m·g·Δy) ve tekerleklerin jiroskopik momenti bu formülde yok: ±%10.
    expect(Math.abs(moment / (m * ay * h) - 1)).toBeLessThan(0.1);
    // Tam denge, kütle merkezine göre, aracın yatay ileri ekseni x_h üzerinde:
    //   Σ (c_i − X) × F_i + Σ Mz_i·n  =  ω × L_dönen   (kararlı durum)
    const { L } = systemMomenta(veh);
    const X = new Vec3().copy(b.position).scale(b.mass);
    let mt = b.mass;
    p.corners.forEach((k, i) => { X.addScaled(c[i]!.hubPosition, k.unsprungMass); mt += k.unsprungMass; });
    X.scale(1 / mt);
    const n = new Vec3(0, 0, 1);
    const M = new Vec3();
    c.forEach((k) => {
      const tx = new Vec3().crossVectors(k.axle, n);
      tx.normalize();
      const ty = new Vec3().crossVectors(n, tx);
      const F = n.clone().scale(k.Fz).addScaled(tx, k.Fx).addScaled(ty, k.Fy);
      M.add(new Vec3().crossVectors(new Vec3().subVectors(k.contactPoint, X), F)).addScaled(n, k.Mz);
    });
    const dL = new Vec3().crossVectors(b.angularVelocity, L);
    const xh = b.vectorToWorld(new Vec3(1, 0, 0), new Vec3());
    xh.z = 0;
    xh.normalize();
    expect(Math.abs(M.clone().sub(dL).dot(xh)) / (m * ay * h)).toBeLessThan(0.03);
  });

  it('yuvarlanma gradyanı analitik değere yakın (±%12) ve viraja doğru değil dışa yatıyor', () => {
    const { world, veh } = setup();
    run(world, veh, 1);
    startRolling(veh, 20, 3);
    run(world, veh, 8, cruise(veh, 20, 3, () => 0.8));
    const att = veh.attitude({ roll: 0, pitch: 0, yaw: 0 });
    const ay = speed(veh) * veh.body.angularVelocity.z;
    // Sola dönüş (ay > 0): gövde sağa (dışa) yatar → roll > 0 (x ekseni etrafında).
    expect(ay).toBeGreaterThan(0);
    expect(att.roll).toBeGreaterThan(0);
    const p = veh.params;
    const sp = sprungMassProperties(p);
    const axleRoll = (i: number, arb: number): number => {
      const t = 2 * p.corners[i]!.geometry.hubPosition.y;
      const ks = t * t * (wheelRate(p.corners[i]!) / 2 + arb);
      const kt = (verticalStiffness(p.tires[i]!, p.tirePressures[i]!) * t * t) / 2;
      return (ks * kt) / (ks + kt);
    };
    const Kf = axleRoll(0, p.antiRollBars.front), Kr = axleRoll(2, p.antiRollBars.rear);
    const xf = p.corners[0].geometry.hubPosition.x, xr = p.corners[2].geometry.hubPosition.x;
    const hra = p.corners[2].geometry.rollCenterHeight + ((p.corners[0].geometry.rollCenterHeight - p.corners[2].geometry.rollCenterHeight) * (sp.centerOfMass.x - xr)) / (xf - xr);
    const hp = sp.centerOfMass.z - hra;
    const gradient = (sp.mass * hp) / (Kf + Kr - sp.mass * G * hp); // rad / (m/s²)
    expect(Math.abs(att.roll / ay / gradient - 1)).toBeLessThan(0.12);
  });

  it('hızlanmada squat (burun kalkar, arka sıkışır); %100 anti-squat geometrisi arka çökmesini azaltır', () => {
    const rearSquat = (anti: number): { pitch: number; qRear: number } => {
      const base = testVehicle();
      const corners = base.corners.map((c, i) => (i >= 2 ? { ...c, geometry: { ...c.geometry, antiPitchAngle: anti } } : c)) as unknown as VehicleParams['corners'];
      const { world, veh } = setup({ ...base, corners });
      run(world, veh, 1);
      const q0 = veh.corners[2]!.q;
      startRolling(veh, 8, 1);
      run(world, veh, 1.0, () => ({ ignition: true, gear: 1, throttle: 0.5 }));
      const att = veh.attitude({ roll: 0, pitch: 0, yaw: 0 });
      return { pitch: att.pitch, qRear: veh.corners[2]!.q - q0 };
    };
    const none = rearSquat(0);
    expect(none.pitch).toBeLessThan(0); // burun kalkar (ISO: +pitch burun aşağı)
    expect(none.qRear).toBeGreaterThan(0); // arka sıkışır
    // %100 anti-squat: tan φ = h/L (içten tahrikli aks; itme temas noktasında).
    const p = testVehicle();
    const L = p.corners[0].geometry.hubPosition.x;
    const full = rearSquat(-Math.atan(p.massProperties.centerOfMass.z / L));
    expect(Math.abs(full.qRear)).toBeLessThan(0.3 * Math.abs(none.qRear));
  });

  it('boyuna yük aktarımı: ΔFz_arka·L = m·a_x·h + ΣJ·α (dönen tekerlek ataleti dahil) ±%3', () => {
    // Sürüklenme ve kaldırma momenti bu dengeye girmez: aerodinamik kapalı (ayrı testi aero.test.ts'de).
    const { world, veh } = setup(testVehicle({ aero: NO_AERO }));
    run(world, veh, 1);
    const static0 = veh.corners[2]!.Fz + veh.corners[3]!.Fz;
    startRolling(veh, 10, 2);
    const T = 1.5, win = 0.05;
    let vA = 0, wA = 0;
    run(world, veh, T, () => ({ ignition: true, gear: 2, throttle: 0.6 }), (t) => {
      if (Math.abs(t - (T - win)) < 1e-9) { vA = speed(veh); wA = veh.powertrain.drivetrain.wheelSpeeds[2]!; }
    });
    const ax = (speed(veh) - vA) / win;
    const alpha = (veh.powertrain.drivetrain.wheelSpeeds[2]! - wA) / win;
    const rear = veh.corners[2]!.Fz + veh.corners[3]!.Fz;
    const p = veh.params;
    const L = p.corners[0].geometry.hubPosition.x - p.corners[2].geometry.hubPosition.x;
    // Tekerlek ve diferansiyel taşıyıcısının açısal ivmesi y ekseninde moment ister.
    const J = p.corners.reduce((s, c) => s + c.spinInertia, 0) + p.drivetrain.rearAxle!.carrierInertia;
    expect(ax).toBeGreaterThan(2);
    const expected = p.massProperties.mass * ax * p.massProperties.centerOfMass.z + J * alpha;
    expect(Math.abs(((rear - static0) * L) / expected - 1)).toBeLessThan(0.03);
  });
});

describe('yol tutuş', () => {
  it('düşük ivmede sapma hızı, doğrusal tek iz modeline yakın (±%8)', () => {
    const { world, veh } = setup();
    run(world, veh, 1);
    const V = 15;
    startRolling(veh, V, 3);
    const sw = 0.5; // simit açısı, rad → ~1.9° tekerlek
    run(world, veh, 6, cruise(veh, V, 3, () => sw));
    const r = veh.body.angularVelocity.z;
    // Tek iz modeli: r = V·δ / (L + K·V²), K = (m_f/C_f − m_r/C_r) (yükler kg, C N/rad aks başına)
    const p = veh.params;
    const L = p.corners[0].geometry.hubPosition.x;
    const ang = [0, 0];
    roadWheelAngles(p.steering, sw, L, 1.5, ang);
    const delta = (ang[0]! + ang[1]!) / 2;
    const o = createTireForces();
    const Ky = (Fz: number): number => magicFormula(p.tires[0].mf, unitScaling(), 0, 0, 0, Fz, 220e3, o).Ky;
    const m = p.massProperties.mass;
    const mf = (m * p.massProperties.centerOfMass.x) / L, mr = m - mf;
    const Cf = 2 * Ky((mf * G) / 2), Cr = 2 * Ky((mr * G) / 2);
    const K = mf / Cf - mr / Cr;
    const expected = (V * delta) / (L + K * V * V);
    expect(K).toBeGreaterThan(0); // önden kayma (understeer) eğilimli araç
    expect(Math.abs(r / expected - 1)).toBeLessThan(0.08);
  });

  /** Artan direksiyonla 6 s içinde ulaşılan en büyük a_y = V·r. */
  const maxAy = (params: VehicleParams, surface: SurfaceParams): number => {
    const { world, veh } = setup(params, new FlatGround(surface));
    run(world, veh, 1);
    startRolling(veh, 18, 3);
    let best = 0;
    run(world, veh, 6, cruise(veh, 18, 3, (t) => Math.min(t * 0.6, 3)), () => { best = Math.max(best, speed(veh) * veh.body.angularVelocity.z); });
    return best;
  };

  it('ıslak zeminde ulaşılabilen en büyük yanal ivme kurudakinden belirgin düşük', () => {
    const dry = maxAy(testVehicle(), SURFACES.dryAsphalt), wet = maxAy(testVehicle(), SURFACES.wetAsphalt);
    expect(dry / G).toBeGreaterThan(0.75);
    // Islak: sürtünme ölçeği 0.7 → oran ≈ 0.7 civarı beklenir (yük aktarımı ve dengesizlik payıyla).
    expect(wet / dry).toBeLessThan(0.85);
    expect(wet / dry).toBeGreaterThan(0.55);
  });

  it('slick hamur sokak lastiğinden daha yüksek yanal ivme verir (μ ölçeği 1.35 → en az %15 fazla)', () => {
    const street = maxAy(testVehicle(), SURFACES.dryAsphalt);
    const slick = maxAy(testVehicle({ compounds: [COMPOUNDS.slick, COMPOUNDS.slick, COMPOUNDS.slick, COMPOUNDS.slick] }), SURFACES.dryAsphalt);
    expect(slick / street).toBeGreaterThan(1.15);
    expect(slick / street).toBeLessThan(1.45);
  });

  it('düşük hızda durma: 2 m/s’den boşta yuvarlanma direnciyle durur; en çok bir küçük geri sallanma, kalıcı titreşim yok', () => {
    const { world, veh } = setup();
    run(world, veh, 1);
    startRolling(veh, 2, 0);
    let minVx = 0;
    let lateMax = 0;
    run(world, veh, 30, () => ({}), (t) => {
      const vx = veh.body.linearVelocity.x;
      minVx = Math.min(minVx, vx);
      if (t > 25) lateMax = Math.max(lateMax, Math.abs(vx));
    });
    // Durunca karkas ve yunuslama yayının sönümlü salınımı küçük bir geri
    // sallanma yapar (gerçek araçta da); 5 mm/s'den küçük kalmalı.
    expect(minVx).toBeGreaterThan(-0.005);
    expect(lateMax).toBeLessThan(1e-4);
    for (const w of veh.powertrain.drivetrain.wheelSpeeds) expect(Math.abs(w)).toBeLessThan(0.01);
  });

  it('patinaj: düşük tutunmada (çim) tam gaz kalkışta arka kayma oranı tepe değerini aşar', () => {
    const { world, veh } = setup(testVehicle(), new FlatGround(SURFACES.grass));
    run(world, veh, 1);
    const d = veh.powertrain.drivetrain;
    d.setGear(1);
    d.engineSpeed = rpm(4000);
    let maxKappa = 0;
    run(world, veh, 2, (t) => ({ ignition: true, gear: 1, throttle: 1, clutch: Math.max(0, 1 - t * 2) }), () => { maxKappa = Math.max(maxKappa, veh.corners[2]!.kappa, veh.corners[3]!.kappa); });
    expect(maxKappa).toBeGreaterThan(0.3);
    expect(speed(veh)).toBeGreaterThan(1);
  });
});

describe('sayısal yakınsama ve sağlamlık', () => {
  it('240/480/960 Hz: 3 s viraj sonunda hız ve sapma hızı farkı < %1', () => {
    const res = [240, 480, 960].map((hz) => {
      const { world, veh } = setup(testVehicle(), new FlatGround(SURFACES.dryAsphalt), hz);
      run(world, veh, 0.5);
      startRolling(veh, 15, 3);
      run(world, veh, 3, () => ({ ignition: true, gear: 3, throttle: 0.3, steering: 0.6 }));
      return { v: speed(veh), r: veh.body.angularVelocity.z };
    });
    const ref = res[2]!;
    for (const r of res.slice(0, 2)) {
      expect(Math.abs(r.v / ref.v - 1)).toBeLessThan(0.01);
      expect(Math.abs(r.r / ref.r - 1)).toBeLessThan(0.01);
    }
  });

  it('tümsekli yoldan geçiş: süspansiyon sıkışır, değerler sonlu, araç yoluna devam eder', () => {
    // 10 m'de 8 cm yüksekliğinde, 1 m uzunluğunda kosinüs tümseği (sol şerit).
    const ground = new FunctionGround((x, y, g) => {
      if (x < 10 || x > 11 || y < 0) return 0;
      const ph = ((x - 10) / 1) * 2 * Math.PI;
      g.gx = 0.04 * Math.sin(ph) * 2 * Math.PI;
      return 0.04 * (1 - Math.cos(ph));
    }, () => SURFACES.dryAsphalt);
    const { world, veh } = setup(testVehicle(), ground);
    run(world, veh, 0.5);
    startRolling(veh, 10, 2);
    let maxQ = 0;
    run(world, veh, 3, cruise(veh, 10, 2, () => 0), () => { maxQ = Math.max(maxQ, veh.corners[0]!.q, veh.corners[2]!.q); });
    expect(maxQ).toBeGreaterThan(0.02);
    expect(veh.body.position.x).toBeGreaterThan(30);
    expect(Math.abs(veh.body.position.y)).toBeLessThan(0.5);
  });
});

describe('direksiyon geometrisi', () => {
  it('Ackermann: p = 1’de cot δ_dış − cot δ_iç = T/L; p = 0’da paralel', () => {
    const out = [0, 0];
    roadWheelAngles({ ratio: 15, ackermann: 1, maxSteeringWheelAngle: 8 }, 3, 2.7, 1.5, out);
    expect(out[0]!).toBeGreaterThan(out[1]!); // sola dönüş: sol (iç) daha çok
    expect(1 / Math.tan(out[1]!) - 1 / Math.tan(out[0]!)).toBeCloseTo(1.5 / 2.7, 9);
    roadWheelAngles({ ratio: 15, ackermann: 0, maxSteeringWheelAngle: 8 }, 3, 2.7, 1.5, out);
    expect(out[0]).toBeCloseTo(out[1]!, 12);
    expect(out[0]).toBeCloseTo(3 / 15, 12);
  });

  it('caster ve KPI: sola dönüşte dış (sağ) tekerlek Δγ ≈ C·sin δ − KPI·(1 − cos δ) kadar negatif kamber kazanır (±%15)', () => {
    const { world, veh } = setup();
    run(world, veh, 0.5);
    const g0 = veh.corners[1]!.gamma;
    run(world, veh, 0.1, () => ({ steering: 6 }));
    // Sağ tekerlek: lastik çerçevesinde γ > 0 jant üstünün sola (araç içine) eğimi demektir.
    const d = veh.corners[1]!.steer;
    const g = veh.params.corners[1].geometry;
    const expected = g.caster * Math.sin(d) - g.kingpinInclination * (1 - Math.cos(d));
    expect(d).toBeGreaterThan(0.3);
    expect(Math.abs((veh.corners[1]!.gamma - g0) / expected - 1)).toBeLessThan(0.15);
  });
});
