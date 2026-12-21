/**
 * Lastik ısıl modeli: tek düğümlü (sırt + karkas toplu) sıcaklık.
 *
 *   C dT/dt = η_k·P_kayma + η_y·P_yuvarlanma − h(v)·A·(T − T_hava) − G_yol·(T − T_yol)
 *   P_kayma       = |F_x·V_sx| + |F_y·V_sy|     temas yüzeyinde kayma sürtünmesi gücü
 *   P_yuvarlanma  = F_rr·|V_x|                  histerezis kaybı (yuvarlanma direnci gücü)
 *   h(v)          = h₀ + h₁·v^0.8
 *
 * Hamurun sıcaklık penceresi tepe sürtünmesini ölçekler:
 *   f(T) = 1 − (1 − f_taban)·min(1, ((T − T_opt)/ΔT)²)
 *   f_taban = coldGrip (T < T_opt) veya hotGrip (T > T_opt)
 * Böylece hamurlar yalnızca μ ile değil, çalışma sıcaklığı ve pencere
 * genişliğiyle de ayrışır (MASTER_PROMPT §6). Soğuk slick, sokak lastiğinden
 * daha az tutar.
 *
 * Tek düğüm, yüzey (sırt) ile iç (karkas) sıcaklığı arasındaki farkı ve
 * sırt boyunca dağılımı temsil etmez; ayrıntılı termal model ve aşınma
 * Aşama 9'dadır. Bütün katsayılar TAHMİNİDİR.
 */

export interface TireThermalParams {
  /** Isıl kapasite, J/K. */
  readonly heatCapacity: number;
  /** Kayma gücünün lastiğe giren payı (geri kalanı yola). */
  readonly slipHeatFraction: number;
  /** Yuvarlanma (histerezis) kaybının lastiğe giren payı. */
  readonly rollingHeatFraction: number;
  /** Havaya taşınım: h₀ (W/m²K), h₁ (W/m²K per (m/s)^0.8), alan (m²). */
  readonly convection: { readonly h0: number; readonly h1: number; readonly area: number };
  /** Yol ile iletim, W/K (temas varken). */
  readonly roadConductance: number;
}

export interface CompoundTemperatureWindow {
  /** En iyi çalışma sıcaklığı, K. */
  readonly optimum: number;
  /** Pencere yarı genişliği, K. */
  readonly width: number;
  /** Pencere dışında (soğuk / sıcak) kalan tutuş oranı. */
  readonly coldGrip: number;
  readonly hotGrip: number;
}

export function gripFactor(w: CompoundTemperatureWindow, T: number): number {
  const x = (T - w.optimum) / w.width;
  const floor = T < w.optimum ? w.coldGrip : w.hotGrip;
  return 1 - (1 - floor) * Math.min(1, x * x);
}

/** Bir adım sonraki sıcaklık (açık Euler; ısıl zaman sabiti onlarca saniye). */
export function tireTemperatureStep(
  p: TireThermalParams,
  T: number,
  slipPower: number,
  rollingPower: number,
  speed: number,
  airTemperature: number,
  roadTemperature: number,
  inContact: boolean,
  dt: number,
): number {
  const h = p.convection.h0 + p.convection.h1 * Math.pow(Math.abs(speed), 0.8);
  const qin = p.slipHeatFraction * Math.max(slipPower, 0) + p.rollingHeatFraction * Math.max(rollingPower, 0);
  const qout = h * p.convection.area * (T - airTemperature) + (inContact ? p.roadConductance * (T - roadTemperature) : 0);
  return T + (dt * (qin - qout)) / p.heatCapacity;
}

export function validateTireThermal(p: TireThermalParams): void {
  if (!(p.heatCapacity > 0)) throw new Error('Lastik ısıl: heatCapacity > 0 olmalı');
  for (const [k, v] of [['slipHeatFraction', p.slipHeatFraction], ['rollingHeatFraction', p.rollingHeatFraction]] as const) {
    if (!(v >= 0 && v <= 1)) throw new Error(`Lastik ısıl: ${k} [0, 1] olmalı`);
  }
  if (!(p.convection.h0 >= 0 && p.convection.h1 >= 0 && p.convection.area > 0 && p.roadConductance >= 0)) {
    throw new Error('Lastik ısıl: taşınım ve iletim katsayıları ≥ 0, alan > 0 olmalı');
  }
}

export function validateTemperatureWindow(w: CompoundTemperatureWindow, name: string): void {
  if (!(w.optimum > 200 && w.optimum < 500) || !(w.width > 0)) throw new Error(`Hamur "${name}": sıcaklık penceresi (K) geçersiz`);
  if (!(w.coldGrip > 0 && w.coldGrip <= 1 && w.hotGrip > 0 && w.hotGrip <= 1)) throw new Error(`Hamur "${name}": coldGrip/hotGrip (0, 1] olmalı`);
}
