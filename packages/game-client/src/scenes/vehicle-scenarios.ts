/**
 * Aşama 3 tarayıcı sahnesinin senaryoları: zemin, başlangıç durumu ve
 * sürücü (kontrol) davranışı. Sürücü mantığı yalnızca kontrol girdisi
 * üretir; bütün hareket fizik çekirdeğinden gelir.
 */
import {
  FlatGround,
  FunctionGround,
  PlaneGround,
  type Ground,
  type SurfaceParams,
  type Vehicle,
  type VehicleControls,
} from '@ccs/physics-core';
import type { DriverInput } from '../input/driver-input.ts';
import { TEST_TRACK_EXTENT, testTrackGround } from './test-track.ts';

export interface KeyState {
  throttle: boolean;
  left: boolean;
  right: boolean;
  clutch: boolean;
}

/** Görsel zemin örgüsünün kapsadığı bölge ve örnekleme aralığı (fizik dünyası, m). */
export interface TerrainExtent {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  readonly spacing: number;
}

export interface ScenarioContext {
  readonly veh: Vehicle;
  /** Senaryo başından beri geçen simülasyon süresi, s. */
  readonly t: number;
  readonly dt: number;
  readonly keys: KeyState;
  /** Kullanıcının seçtiği vites (serbest sürüş). */
  readonly selectedGear: number;
  /** Klavye sürüş girdisi (Aşama 7): pedal ve direksiyon rampaları, fren, el freni. */
  readonly driver: DriverInput;
}

export interface Scenario {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly terrain: TerrainExtent;
  ground(surface: SurfaceParams): Ground;
  setup(veh: Vehicle): void;
  control(ctx: ScenarioContext): Partial<VehicleControls>;
}

const IDLE = 800 * (Math.PI / 30);
const rpmOf = (veh: Vehicle): number => veh.powertrain.drivetrain.engineSpeed * (30 / Math.PI);
const speedOf = (veh: Vehicle): number => Math.hypot(veh.body.linearVelocity.x, veh.body.linearVelocity.y);

function startRolling(veh: Vehicle, v: number, gear: number): void {
  veh.body.linearVelocity.set(v, 0, 0);
  const d = veh.powertrain.drivetrain;
  d.wheelSpeeds.fill(v / (veh.params.tires[2].mf.UNLOADED_RADIUS - 0.012));
  d.setGear(gear);
  d.engineSpeed = Math.max(d.inputShaftSpeed, IDLE);
  veh.controls = { ...veh.controls, gear };
}

function idleRunning(veh: Vehicle): void {
  veh.powertrain.drivetrain.engineSpeed = IDLE;
}

/**
 * Devir kontrollü debriyaj: düşük hızda motor devri 1500–3000 rpm arasında
 * kademeli kavrar (stop etmeyi önler), vites değişiminden sonra kısa süre basılı.
 */
function autoClutch(veh: Vehicle, gear: number, sinceShift: number): number {
  if (gear === 0) return 1;
  if (sinceShift < 0.25) return 1;
  if (speedOf(veh) > 6) return 0;
  return Math.min(Math.max((3000 - rpmOf(veh)) / 1500, 0), 1);
}

/** Hedef hızı oransal gazla tutan sürücü. */
const cruise = (veh: Vehicle, target: number): number => Math.min(Math.max(0.15 + 0.4 * (target - speedOf(veh)), 0), 1);

const flat = (x0: number, x1: number, y0: number, y1: number): TerrainExtent => ({ x0, x1, y0, y1, spacing: 10 });

/** Senaryo durumu (vites değişim zamanı vb.) senaryo nesnesi başına tutulur. */
function shifter() {
  let gear = 1, lastShift = -1;
  return {
    reset(g: number): void { gear = g; lastShift = -1; },
    update(veh: Vehicle, t: number, upRpm: number, maxGear: number): { gear: number; sinceShift: number } {
      if (rpmOf(veh) > upRpm && gear < maxGear && t - lastShift > 0.6) { gear++; lastShift = t; }
      return { gear, sinceShift: lastShift < 0 ? 1e9 : t - lastShift };
    },
  };
}

export function createScenarios(): Scenario[] {
  const accel = shifter();

  return [
    {
      id: 'free',
      name: 'Serbest sürüş (klavye)',
      description: 'W gaz · S fren · A/D direksiyon · Q/E vites · Boşluk debriyaj · X el freni. Debriyaj düşük hızda devir kontrollü otomatik kavrar.',
      terrain: flat(-200, 200, -200, 200),
      ground: (s) => new FlatGround(s),
      setup: (veh) => { idleRunning(veh); },
      control: ({ veh, dt, driver }) => driver.update(dt, speedOf(veh), autoClutch(veh, driver.gear, 1e9)),
    },
    {
      id: 'track',
      name: 'Test pisti (klavye)',
      description: '650 m düz şerit: kenarlarda kerb, 150. metrede sol izde 6 cm tümsek, 300–400 m arası %4 yokuş ve iniş, şerit dışı çim. Kontroller serbest sürüşle aynı. Zemin seçimi bu senaryoda kullanılmaz.',
      terrain: TEST_TRACK_EXTENT,
      ground: () => testTrackGround(),
      setup: (veh) => { idleRunning(veh); },
      control: ({ veh, dt, driver }) => driver.update(dt, speedOf(veh), autoClutch(veh, driver.gear, 1e9)),
    },
    {
      id: 'static',
      name: 'Statik oturma',
      description: 'Araç tasarım konumunda bırakılır; yaylar ve lastikler statik dengeye oturur. Tekerlek yükleri: ön/arka ağırlık dağılımı.',
      terrain: flat(-50, 50, -50, 50),
      ground: (s) => new FlatGround(s),
      setup: () => {},
      control: () => ({}),
    },
    {
      id: 'launch',
      name: 'Kalkış ve hızlanma',
      description: '1. viteste tam gaz kalkış, devir kontrollü debriyaj, 7000 rpm’de vites (4. vitese kadar). Arka tekerlek kayma oranını ve squat’ı izleyin.',
      terrain: flat(-50, 700, -60, 60),
      ground: (s) => new FlatGround(s),
      setup: (veh) => { idleRunning(veh); accel.reset(1); },
      control: ({ veh, t }) => {
        const s = accel.update(veh, t, 7000, 4);
        return { ignition: true, gear: s.gear, throttle: t < 0.3 ? 0.4 : 1, clutch: autoClutch(veh, s.gear, s.sinceShift) };
      },
    },
    {
      id: 'circle',
      name: 'Sabit yarıçaplı viraj (72 km/s)',
      description: '20 m/s’de direksiyon 2 s’de 0.8 rad’a çıkar ve tutulur. Yanal yük aktarımı, gövde yatması, kayma açıları.',
      terrain: flat(-150, 150, -150, 150),
      ground: (s) => new FlatGround(s),
      setup: (veh) => startRolling(veh, 20, 3),
      control: ({ veh, t }) => ({ ignition: true, gear: 3, throttle: cruise(veh, 20), steering: 0.8 * Math.min(t / 2, 1) }),
    },
    {
      id: 'slalom',
      name: 'Slalom (65 km/s, 0.5 Hz)',
      description: 'Direksiyon 1.2·sin(2π·0.5·t) rad. Geçici tepki: lastik gevşeme boyu, gövde yatma gecikmesi.',
      terrain: flat(-50, 900, -60, 60),
      ground: (s) => new FlatGround(s),
      setup: (veh) => startRolling(veh, 18, 3),
      control: ({ veh, t }) => ({ ignition: true, gear: 3, throttle: cruise(veh, 18), steering: 1.2 * Math.sin(Math.PI * t) }),
    },
    {
      id: 'bumps',
      name: 'Tümsekli yol (43 km/s)',
      description: 'Her 8 m’de bir, sırayla sol ve sağ şeritte 6 cm’lik kosinüs tümsekleri. Süspansiyon sıkışması, tekerlek yükü dalgalanması.',
      terrain: { x0: -20, x1: 420, y0: -6, y1: 6, spacing: 0.2 },
      ground: (s) => new FunctionGround((x, y, g) => {
        g.gx = 0; g.gy = 0;
        if (x < 10 || x > 400) return 0;
        const k = Math.floor((x - 10) / 8);
        const local = x - 10 - k * 8;
        if (local > 0.8) return 0;
        const left = k % 2 === 0;
        if ((left && y < 0) || (!left && y > 0)) return 0;
        const ph = (local / 0.8) * 2 * Math.PI;
        g.gx = (0.03 * Math.sin(ph) * 2 * Math.PI) / 0.8;
        return 0.03 * (1 - Math.cos(ph));
      }, () => s),
      setup: (veh) => startRolling(veh, 12, 2),
      control: ({ veh }) => ({ ignition: true, gear: 2, throttle: cruise(veh, 12) }),
    },
    {
      id: 'drop',
      name: 'Düşme (0.3 m)',
      description: 'Araç 0.3 m yükseklikten bırakılır. Tampon, amortisör ve lastik dikey yayının etkileşimi.',
      terrain: flat(-50, 50, -50, 50),
      ground: (s) => new FlatGround(s),
      setup: (veh) => { veh.body.position.z += 0.3; veh.body.updateDerived(); },
      control: () => ({}),
    },
    {
      id: 'slope',
      name: '%15 yan eğimde bekleme',
      description: 'Motor kapalı, boşta. Durgun lastik karkas yayıyla aracı tutar; yanal kayma milimetrenin altında kalmalı.',
      terrain: { x0: -40, x1: 40, y0: -40, y1: 40, spacing: 10 },
      ground: (s) => new PlaneGround(s, 0, 0.15),
      setup: () => {},
      control: () => ({}),
    },
  ];
}
