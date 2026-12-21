/**
 * @ccs/units — sınır katmanı birim dönüşümleri.
 *
 * Kural (MASTER_PROMPT §2.2): Fizik hesapları yalnızca SI ile yapılır.
 * Bu paket yalnızca veri girişi (araç/parça dosyaları, kaynak belgeler) ve
 * kullanıcı arayüzü tarafından kullanılır. @ccs/physics-core bu paketi
 * içe aktaramaz; bu kural packages/physics-tests altında test edilir.
 *
 * İsimlendirme: `fromX` → X biriminden SI'a, `toX` → SI'dan X birimine.
 *
 * Sıcaklık: İç birim Kelvin'dir (bkz. docs/architecture/README.md, ADR-004).
 */

// ---- Tam tanımlı dönüşüm katsayıları (uluslararası tanımlar) ----
/** 1 inç = 0.0254 m (tam). */
export const METRES_PER_INCH = 0.0254;
/** 1 mil = 1609.344 m (tam). */
export const METRES_PER_MILE = 1609.344;
/** 1 lb = 0.45359237 kg (tam). */
export const KILOGRAMS_PER_POUND = 0.45359237;
/** Standart yerçekimi ivmesi, m/s² (tanım gereği tam). */
export const STANDARD_GRAVITY = 9.80665;
/** 1 bar = 100 000 Pa (tam). */
export const PASCALS_PER_BAR = 100_000;
/** 1 psi = lbf/in² ≈ 6894.757293168361 Pa (lb ve inç tanımlarından türetilir). */
export const PASCALS_PER_PSI = (KILOGRAMS_PER_POUND * STANDARD_GRAVITY) / (METRES_PER_INCH * METRES_PER_INCH);
/** Mekanik beygir (hp) = 550 ft·lbf/s ≈ 745.6998715822702 W. */
export const WATTS_PER_HP = 550 * 0.3048 * KILOGRAMS_PER_POUND * STANDARD_GRAVITY;
/** Metrik beygir (PS / DIN) = 75 kgf·m/s = 735.49875 W (tam). */
export const WATTS_PER_PS = 75 * STANDARD_GRAVITY;
/** 1 lbf·ft ≈ 1.3558179483314004 N·m. */
export const NEWTON_METRES_PER_LBFT = KILOGRAMS_PER_POUND * STANDARD_GRAVITY * 0.3048;
/** 0 °C = 273.15 K (tam). */
export const KELVIN_AT_ZERO_CELSIUS = 273.15;

// ---- Hız ----
export const fromKmh = (kmh: number): number => kmh / 3.6;
export const toKmh = (ms: number): number => ms * 3.6;
export const fromMph = (mph: number): number => (mph * METRES_PER_MILE) / 3600;
export const toMph = (ms: number): number => (ms * 3600) / METRES_PER_MILE;

// ---- Açısal hız ----
export const fromRpm = (rpm: number): number => (rpm * 2 * Math.PI) / 60;
export const toRpm = (radPerS: number): number => (radPerS * 60) / (2 * Math.PI);

// ---- Açı ----
export const fromDeg = (deg: number): number => (deg * Math.PI) / 180;
export const toDeg = (rad: number): number => (rad * 180) / Math.PI;

// ---- Uzunluk ----
export const fromMm = (mm: number): number => mm / 1000;
export const toMm = (m: number): number => m * 1000;
export const fromInch = (inch: number): number => inch * METRES_PER_INCH;
export const toInch = (m: number): number => m / METRES_PER_INCH;

// ---- Kütle ----
export const fromLb = (lb: number): number => lb * KILOGRAMS_PER_POUND;
export const toLb = (kg: number): number => kg / KILOGRAMS_PER_POUND;

// ---- Basınç ----
export const fromBar = (bar: number): number => bar * PASCALS_PER_BAR;
export const toBar = (pa: number): number => pa / PASCALS_PER_BAR;
export const fromPsi = (psi: number): number => psi * PASCALS_PER_PSI;
export const toPsi = (pa: number): number => pa / PASCALS_PER_PSI;

// ---- Güç ----
export const fromKw = (kw: number): number => kw * 1000;
export const toKw = (w: number): number => w / 1000;
export const fromHp = (hp: number): number => hp * WATTS_PER_HP;
export const toHp = (w: number): number => w / WATTS_PER_HP;
export const fromPs = (ps: number): number => ps * WATTS_PER_PS;
export const toPs = (w: number): number => w / WATTS_PER_PS;

// ---- Tork ----
export const fromLbFt = (lbft: number): number => lbft * NEWTON_METRES_PER_LBFT;
export const toLbFt = (nm: number): number => nm / NEWTON_METRES_PER_LBFT;

// ---- Sıcaklık ----
export const fromCelsius = (c: number): number => c + KELVIN_AT_ZERO_CELSIUS;
export const toCelsius = (k: number): number => k - KELVIN_AT_ZERO_CELSIUS;

// ---- İvme ----
export const fromG = (g: number): number => g * STANDARD_GRAVITY;
export const toG = (ms2: number): number => ms2 / STANDARD_GRAVITY;
