/**
 * Test pisti: programlanmış (deterministik) sürücüyle araç testleri
 * (MASTER_PROMPT §11, requirements-review R9).
 *
 * Her test, koşulları açıkça yazılı bir sürücü stratejisi kullanır: kalkış
 * devri, debriyaj bırakma süresi, vites değiştirme devri ve süresi, fren
 * pedalı. Dergi ölçümleri insan sürücüyle ve belgelenmemiş koşullarla
 * yapıldığından sonuçlar tek bir sayı yerine kaynaklı bir ARALIKLA
 * karşılaştırılır.
 *
 * Bütün testler düz, kuru asfalt zeminde ve ISA deniz seviyesi koşullarında
 * yapılır (aksi belirtilmedikçe). Sürücü kütlesi parametrelerde yoksa
 * eklenmez.
 */
import { FlatGround, SURFACES, Vehicle, World, type SurfaceParams, type VehicleControls, type VehicleParams } from '@ccs/physics-core';

const RPM = (2 * Math.PI) / 60;

export interface TrackOptions {
  readonly hz?: number;
  readonly surface?: SurfaceParams;
}

export interface Session {
  readonly world: World;
  readonly veh: Vehicle;
  /** Simülasyon süresi, s. */
  time: number;
}

const IDLE: VehicleControls = { throttle: 0, clutch: 0, gear: 0, ignition: true, starter: false, steering: 0, brake: 0, handbrake: 0 };

/** Aracı zemine koyar ve 1 s oturtur (motor kapalı, el freni çekili). */
export function startSession(params: VehicleParams, opts: TrackOptions = {}): Session {
  const world = new World({ frequency: opts.hz ?? 240, invariantPolicy: 'throw' });
  const veh = new Vehicle(params, new FlatGround(opts.surface ?? SURFACES.dryAsphalt));
  veh.attach(world);
  veh.placeOnGround(0, 0, 0);
  const s: Session = { world, veh, time: 0 };
  drive(s, 1, () => ({ ignition: false, handbrake: 1 }));
  return s;
}

export function speedOf(veh: Vehicle): number {
  return Math.hypot(veh.body.linearVelocity.x, veh.body.linearVelocity.y);
}

/** `seconds` boyunca sürer; `each` true dönerse erken biter. */
export function drive(s: Session, seconds: number, ctl: (s: Session) => Partial<VehicleControls>, each?: (s: Session) => boolean | void): void {
  const n = Math.round(seconds / s.world.dt);
  for (let i = 0; i < n; i++) {
    s.veh.controls = { ...IDLE, ...ctl(s) };
    s.world.step();
    s.time += s.world.dt;
    if (each?.(s) === true) return;
  }
}

/** Aracı verilen hızda ve viteste, debriyaj bağlı yuvarlanır duruma getirir (motor devri tekerleklerden). */
export function setRolling(s: Session, v: number, gear: number): void {
  const veh = s.veh, d = veh.powertrain.drivetrain;
  veh.body.linearVelocity.set(v, 0, 0);
  for (let i = 0; i < 4; i++) {
    const r = veh.corners[i]!.effectiveRadius > 0 ? veh.corners[i]!.effectiveRadius : veh.params.tires[i]!.mf.UNLOADED_RADIUS;
    d.wheelSpeeds[i] = v / r;
  }
  d.setGear(gear);
  d.engineSpeed = d.inputShaftSpeed;
}

export interface ShiftStrategy {
  /** Kalkış devri, rad/s (debriyaj basılı, gaz denetimli). */
  readonly launchSpeed: number;
  /** Debriyaj bırakma süresi, s (doğrusal). */
  readonly clutchRelease: number;
  /** Kalkıştaki gaz (patinajı sınırlamak için < 1 olabilir). */
  readonly launchThrottle: number;
  /** Vites büyütme devri, rad/s. */
  readonly shiftSpeed: number;
  /** Vites değiştirme süresi (debriyaj basılı, gaz kapalı), s. */
  readonly shiftTime: number;
  readonly tcs: boolean;
}

export function defaultShiftStrategy(redline: number): ShiftStrategy {
  return { launchSpeed: 4500 * RPM, clutchRelease: 0.3, launchThrottle: 1, shiftSpeed: redline - 150 * RPM, shiftTime: 0.2, tcs: false };
}

export interface VehicleAccelerationResult {
  /** Hız eşiklerine varış zamanları, s (eşik km/h → s); ulaşılmayan null. */
  readonly times: Readonly<Record<number, number | null>>;
  /** Kalkıştan 1000 m süresi, s. */
  readonly standingKm: number | null;
  readonly maxSpeed: number;
  /** İstenen mesafe işaretlerinde (m) varış zamanı ve hızı (m/s); ulaşılmayan null. */
  readonly distanceMarks: Readonly<Record<number, { readonly time: number; readonly speed: number } | null>>;
}

/**
 * Duran araçtan tam gaz hızlanma. Debriyaj basılıyken motor kalkış devrine
 * getirilir (marş + gaz denetimi), sonra debriyaj bırakılır.
 */
export function accelerationTest(
  params: VehicleParams, strategy: ShiftStrategy, thresholdsKmh: readonly number[], duration = 40,
  opts: TrackOptions & { onStep?: (s: Session, t: number) => void; distances?: readonly number[] } = {},
): VehicleAccelerationResult {
  const s = startSession(params, opts);
  const veh = s.veh, d = veh.powertrain.drivetrain;
  if (veh.tcs) veh.tcs.enabled = strategy.tcs;
  // Motoru çalıştır ve kalkış devrinde tut (debriyaj basılı, 1. vites).
  drive(s, 1.5, (ss) => ({ starter: ss.time < 1.6, clutch: 1, gear: 1, throttle: d.engineSpeed < strategy.launchSpeed ? 0.6 : 0 }));
  const x0 = veh.body.position.x, t0 = s.time;
  const times: Record<number, number | null> = {};
  for (const k of thresholdsKmh) times[k] = null;
  const marks: Record<number, { time: number; speed: number } | null> = {};
  const distances = opts.distances ?? [];
  for (const d of distances) marks[d] = null;
  let gear = 1, shiftAt = -1, releaseAt = 0, km: number | null = null, vmax = 0, launching = true;
  drive(s, duration, (ss) => {
    const t = ss.time - t0;
    if (shiftAt < 0 && !launching && gear < params.drivetrain.gearbox.ratios.length && d.engineSpeed >= strategy.shiftSpeed) shiftAt = t;
    if (shiftAt >= 0 && t - shiftAt >= strategy.shiftTime) { gear++; shiftAt = -1; releaseAt = t; }
    if (shiftAt >= 0) return { gear, clutch: 1, throttle: 0 };
    if (gear === 1 && launching) {
      // Kalkış: debriyaj kaydırılarak motor kalkış devrinde tutulur (oransal
      // denetim); giriş mili motor devrine yetişince debriyaj tamamen bırakılır.
      if (d.inputShaftSpeed >= 0.97 * d.engineSpeed && t > strategy.clutchRelease) launching = false;
      const ramp = Math.max(0, 1 - t / strategy.clutchRelease);
      const hold = 0.5 + 2.0 * (strategy.launchSpeed - d.engineSpeed) / strategy.launchSpeed;
      return { gear, clutch: Math.min(1, Math.max(ramp, hold, 0)), throttle: strategy.launchThrottle };
    }
    const clutch = Math.max(0, 1 - (t - releaseAt) / 0.1);
    return { gear, clutch, throttle: 1 };
  }, (ss) => {
    const v = speedOf(ss.veh), t = ss.time - t0;
    opts.onStep?.(ss, t);
    vmax = Math.max(vmax, v);
    for (const k of thresholdsKmh) if (times[k] === null && v >= k / 3.6) times[k] = t;
    const x = ss.veh.body.position.x - x0;
    if (km === null && x >= 1000) km = t;
    for (const dm of distances) if (marks[dm] === null && x >= dm) marks[dm] = { time: t, speed: v };
    return km !== null && thresholdsKmh.every((k) => times[k] !== null) && distances.every((dm) => marks[dm] !== null);
  });
  return { times, standingKm: km, maxSpeed: vmax, distanceMarks: marks };
}

/** Belirtilen viteste, sabit hızdan tam gaz ara hızlanma (ör. 80–120 km/h, 4. vites). */
export function elasticityTest(params: VehicleParams, gear: number, fromKmh: number, toKmh: number, opts: TrackOptions = {}): number | null {
  const s = startSession(params, opts);
  if (s.veh.tcs) s.veh.tcs.enabled = false;
  setRolling(s, fromKmh / 3.6, gear);
  const t0 = s.time;
  let t: number | null = null;
  drive(s, 30, () => ({ gear, throttle: 1 }), (ss) => { if (speedOf(ss.veh) >= toKmh / 3.6) { t = ss.time - t0; return true; } return false; });
  return t;
}

export interface BrakingResult {
  /** fromKmh'den durana kadar mesafe, m (eşik geçişinden itibaren). */
  readonly distance: number;
  readonly time: number;
  readonly meanDeceleration: number;
}

/**
 * Tam fren: araç fromKmh'nin biraz üstünde yuvarlanırken (debriyaj basılı)
 * pedal 1'e basılır; mesafe hız fromKmh'nin altına indiği andan ölçülür.
 */
export function brakingTest(params: VehicleParams, fromKmh: number, opts: TrackOptions & { abs?: boolean } = {}): BrakingResult {
  const s = startSession(params, opts);
  if (s.veh.abs) s.veh.abs.enabled = opts.abs ?? true;
  setRolling(s, fromKmh / 3.6 + 1.5, 0);
  drive(s, 0.3, () => ({}));
  let x0 = NaN, t0 = NaN;
  drive(s, 20, () => ({ brake: 1, clutch: 1 }), (ss) => {
    const v = speedOf(ss.veh);
    if (Number.isNaN(x0) && v <= fromKmh / 3.6) { x0 = ss.veh.body.position.x; t0 = ss.time; }
    return v < 0.05;
  });
  const distance = s.veh.body.position.x - x0, time = s.time - t0;
  return { distance, time, meanDeceleration: (fromKmh / 3.6) ** 2 / (2 * distance) };
}

/**
 * En yüksek hız: 6. viteste (veya verilen viteste) tam gaz, ivme 0.005 m/s²
 * altına inene kadar. Elektronik hız sınırlayıcı MODELLENMEDİ: sonuç aracın
 * fiziksel (sınırsız) en yüksek hızıdır.
 */
export function topSpeedTest(params: VehicleParams, gear: number, startKmh = 200, opts: TrackOptions = {}): number {
  const s = startSession(params, opts);
  if (s.veh.tcs) s.veh.tcs.enabled = false;
  setRolling(s, startKmh / 3.6, gear);
  let prev = speedOf(s.veh), lastCheck = s.time;
  drive(s, 400, () => ({ gear, throttle: 1 }), (ss) => {
    if (ss.time - lastCheck >= 2) {
      const v = speedOf(ss.veh);
      const a = (v - prev) / (ss.time - lastCheck);
      prev = v; lastCheck = ss.time;
      return Math.abs(a) < 0.005;
    }
    return false;
  });
  return speedOf(s.veh);
}

export interface SkidpadResult {
  /** Yarıçapı ±%3 içinde tutarken 1 s boyunca sürdürülen en büyük yanal ivme, m/s². */
  readonly lateralAcceleration: number;
  readonly speed: number;
  /**
   * En iyi pencerede ön ve arka aks ortalama kayma açıları, rad (mutlak
   * değer, iki tekerleğin ortalaması). Fark (ön − arka) sınırdaki dengeyi
   * gösterir: pozitif önden kayma (understeer), negatif arkadan kayma.
   */
  readonly frontSlipAngle: number;
  readonly rearSlipAngle: number;
}

/**
 * Sabit yarıçaplı daire (skidpad): direksiyon, yol eğriliği hatasına PI
 * denetimiyle; hız hedefi yavaşça artırılır. Yarıçap tutulamayınca biter.
 * Eğrilik ölçümü κ = r/v (sapma hızı / hız).
 */
export function skidpadTest(params: VehicleParams, radius: number, gear = 2, opts: TrackOptions = {}): SkidpadResult {
  const s = startSession(params, opts);
  if (s.veh.tcs) s.veh.tcs.enabled = false;
  const v0 = Math.sqrt(0.3 * 9.81 * radius);
  setRolling(s, v0, gear);
  const ratio = params.steering.ratio, L = params.corners[0]!.geometry.hubPosition.x - params.corners[2]!.geometry.hubPosition.x;
  let integ = 0, vTarget = v0, best = 0, bestF = 0, bestR = 0;
  const window: number[] = [], winF: number[] = [], winR: number[] = [];
  const dt = s.world.dt, winN = Math.round(1 / dt);
  let lost = 0;
  drive(s, 240, () => {
    const v = Math.max(speedOf(s.veh), 1);
    const kErr = 1 / radius - s.veh.body.angularVelocity.z / v;
    integ += kErr * dt;
    const steer = ratio * (L / radius + 4 * kErr * L * 10 + 20 * integ * L);
    vTarget += 0.03 * dt;
    const throttle = Math.min(Math.max(0.2 + 0.5 * (vTarget - v), 0), 1);
    return { gear, throttle, steering: Math.max(-params.steering.maxSteeringWheelAngle, Math.min(params.steering.maxSteeringWheelAngle, steer)) };
  }, (ss) => {
    const v = speedOf(ss.veh), r = ss.veh.body.angularVelocity.z;
    const R = r > 1e-6 ? v / r : Infinity;
    const ok = Math.abs(R / radius - 1) < 0.03;
    const c = ss.veh.corners;
    window.push(ok ? v * r : NaN);
    winF.push((Math.abs(c[0]!.alpha) + Math.abs(c[1]!.alpha)) / 2);
    winR.push((Math.abs(c[2]!.alpha) + Math.abs(c[3]!.alpha)) / 2);
    if (window.length > winN) { window.shift(); winF.shift(); winR.shift(); }
    if (window.length === winN && window.every((a) => !Number.isNaN(a))) {
      const m = Math.min(...window);
      if (m > best) {
        best = m;
        bestF = winF.reduce((a, b) => a + b, 0) / winN;
        bestR = winR.reduce((a, b) => a + b, 0) / winN;
      }
    }
    lost = ok ? 0 : lost + dt;
    return ss.time > 20 && lost > 3;
  });
  return { lateralAcceleration: best, speed: Math.sqrt(best * radius), frontSlipAngle: bestF, rearSlipAngle: bestR };
}
