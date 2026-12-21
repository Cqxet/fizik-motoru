/**
 * Klavye sürüş girdisi → araç kontrolleri (Aşama 7).
 *
 * Tuşlar ikili (basılı/değil) olduğundan pedallar ve direksiyon hız
 * sınırlı rampalarla süzülür; aksi halde dijital tuş, fiziğe adım fonksiyonu
 * gibi girer (ani tam gaz, ani tam direksiyon). Rampalar zaman tabanlıdır
 * (dt ile) ve fizik frekansından bağımsızdır. Direksiyon hızı araç hızıyla
 * azalır (yüksek hızda klavyeyle aşırı direksiyonu önler).
 *
 * Bu modül yalnızca kontrol girdisi üretir; bütün hareket fizik
 * çekirdeğinden gelir.
 */
import type { VehicleControls } from '@ccs/physics-core';

export interface DriverKeys {
  throttle: boolean;
  brake: boolean;
  handbrake: boolean;
  left: boolean;
  right: boolean;
  clutch: boolean;
}

export const emptyKeys = (): DriverKeys => ({ throttle: false, brake: false, handbrake: false, left: false, right: false, clutch: false });

/** Tuş kodu → girdi. W/↑ gaz, S/↓ fren, A/D/←/→ direksiyon, Boşluk debriyaj, X el freni; Q/E vites. */
export const DEFAULT_KEY_MAP: Readonly<Record<string, keyof DriverKeys>> = {
  KeyW: 'throttle', ArrowUp: 'throttle', KeyS: 'brake', ArrowDown: 'brake',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'clutch', KeyX: 'handbrake',
};
export const GEAR_UP_KEY = 'KeyE';
export const GEAR_DOWN_KEY = 'KeyQ';

export interface DriverInputParams {
  /** Pedal yükselme / düşme hızları, 1/s. */
  readonly pedalRise: number;
  readonly pedalFall: number;
  /** Duran araçta direksiyon simidi hızı, rad/s; hızla v_ref/(v_ref + v) oranında azalır. */
  readonly steerRate: number;
  readonly steerRateReferenceSpeed: number;
  /** Simidin en büyük açısı, rad. */
  readonly maxSteering: number;
  /** Klavyeyle verilen en büyük simit açısının, araç hızına göre azaltılmış payı: max·v_ref/(v_ref + v). */
  readonly steerLimitReferenceSpeed: number;
  /** Vites değişiminden sonra otomatik debriyajın basılı kaldığı süre, s. */
  readonly shiftClutchTime: number;
  readonly maxGear: number;
}

export function defaultDriverInputParams(maxSteering: number, maxGear: number): DriverInputParams {
  return { pedalRise: 4, pedalFall: 8, steerRate: 6, steerRateReferenceSpeed: 15, maxSteering, steerLimitReferenceSpeed: 25, shiftClutchTime: 0.25, maxGear };
}

const approach = (x: number, target: number, rise: number, fall: number, dt: number): number =>
  target > x ? Math.min(target, x + rise * dt) : Math.max(target, x - fall * dt);

export class DriverInput {
  readonly params: DriverInputParams;
  readonly keys: DriverKeys = emptyKeys();
  gear = 0;
  private throttle = 0;
  private brake = 0;
  private handbrake = 0;
  private steering = 0;
  private sinceShift = Infinity;

  constructor(params: DriverInputParams) {
    this.params = params;
  }

  shiftUp(): void { if (this.gear < this.params.maxGear) { this.gear++; this.sinceShift = 0; } }
  shiftDown(): void { if (this.gear > -1) { this.gear--; this.sinceShift = 0; } }

  /**
   * Bir fizik adımı için kontrolleri üretir.
   * @param speed araç hızı, m/s (direksiyon hızı ve sınırı için)
   * @param launchClutch kalkışta otomatik debriyaj (0..1), sürücü kontrolüne ek; 0 ise yok
   */
  update(dt: number, speed: number, launchClutch = 0): VehicleControls {
    const p = this.params, k = this.keys;
    this.sinceShift += dt;
    this.throttle = approach(this.throttle, k.throttle ? 1 : 0, p.pedalRise, p.pedalFall, dt);
    this.brake = approach(this.brake, k.brake ? 1 : 0, p.pedalRise * 1.5, p.pedalFall, dt);
    this.handbrake = approach(this.handbrake, k.handbrake ? 1 : 0, p.pedalRise * 2, p.pedalFall, dt);
    const limit = p.maxSteering * p.steerLimitReferenceSpeed / (p.steerLimitReferenceSpeed + Math.abs(speed));
    const target = k.left ? limit : k.right ? -limit : 0;
    const rate = p.steerRate * p.steerRateReferenceSpeed / (p.steerRateReferenceSpeed + Math.abs(speed));
    this.steering = approach(this.steering, target, rate, rate, dt);
    const shifting = this.sinceShift < p.shiftClutchTime;
    const clutch = k.clutch || shifting ? 1 : this.gear === 0 ? 1 : Math.min(Math.max(launchClutch, 0), 1);
    return {
      throttle: shifting ? 0 : this.throttle, brake: this.brake, handbrake: this.handbrake, steering: this.steering,
      clutch, gear: this.gear, ignition: true, starter: false,
    };
  }
}
