/**
 * Test pisti zemini (Aşama 7): fizik ve görsel aynı fonksiyonu kullanır.
 *
 * Düzen (fizik dünyası, x ileri, y sola, m):
 *  - x ∈ [−50, 600], |y| ≤ 6: düz asfalt şerit; kenarlarında 1 m genişliğinde
 *    kerb (yüzey "kerb", 4 cm yükseklik, kosinüs kesitli)
 *  - x ∈ [150, 151.5], y > 0: 6 cm yüksekliğinde kosinüs tümsek (sol iz)
 *  - x ∈ [300, 400]: %4 yokuş ve geri iniş (yumuşak geçişli)
 *  - |y| > 7: çim
 * Bütün yükseklikler sürekli ve türevlenebilir (gradyan analitik).
 */
import { FunctionGround, SURFACES, type Ground, type SurfaceParams } from '@ccs/physics-core';

const KERB_IN = 6, KERB_OUT = 7, KERB_H = 0.04;
const BUMP_X0 = 150, BUMP_L = 1.5, BUMP_H = 0.06;
const HILL_X0 = 300, HILL_X1 = 400, HILL_GRADE = 0.04, HILL_RAMP = 10;

/** Yumuşak basamak s(u) = (1 − cos πu)/2, u ∈ [0, 1]; türevi π/2·sin πu. */
const smooth = (u: number): [number, number] => {
  if (u <= 0) return [0, 0];
  if (u >= 1) return [1, 0];
  return [(1 - Math.cos(Math.PI * u)) / 2, (Math.PI / 2) * Math.sin(Math.PI * u)];
};

/** ∫₀ᵘ s(t) dt: kesin integral (yokuş yüksekliği için). */
const smoothIntegral = (u: number): number => (u <= 0 ? 0 : u >= 1 ? u - 0.5 : u / 2 - Math.sin(Math.PI * u) / (2 * Math.PI));

/**
 * Yokuş: eğim profili g(x) = G·[s(u_a) − 2·s(u_b) + s(u_c)] (çıkış, plato
 * yerine tepe, iniş, düzlüğe dönüş); yükseklik bunun kesin integrali.
 * Yükseklik ve dh/dx.
 */
function hill(x: number): [number, number] {
  const mid = 0.5 * (HILL_X0 + HILL_X1), R = HILL_RAMP;
  const a = HILL_X0, b = mid - R / 2, c = HILL_X1 - R;
  const z = HILL_GRADE * R * (smoothIntegral((x - a) / R) - 2 * smoothIntegral((x - b) / R) + smoothIntegral((x - c) / R));
  const g = HILL_GRADE * (smooth((x - a) / R)[0] - 2 * smooth((x - b) / R)[0] + smooth((x - c) / R)[0]);
  return [z, g];
}

export function trackHeight(x: number, y: number, grad: { gx: number; gy: number }): number {
  let z = 0, gx = 0, gy = 0;
  const ay = Math.abs(y), sy = Math.sign(y);
  if (ay > KERB_IN && ay < KERB_OUT) {
    const u = (ay - KERB_IN) / (KERB_OUT - KERB_IN);
    z += KERB_H * Math.sin(Math.PI * u);
    gy += sy * KERB_H * Math.PI * Math.cos(Math.PI * u) / (KERB_OUT - KERB_IN);
  }
  if (y > 0 && y < KERB_IN && x > BUMP_X0 && x < BUMP_X0 + BUMP_L) {
    const u = (x - BUMP_X0) / BUMP_L;
    z += (BUMP_H / 2) * (1 - Math.cos(2 * Math.PI * u));
    gx += (BUMP_H / 2) * (2 * Math.PI / BUMP_L) * Math.sin(2 * Math.PI * u);
  }
  const [hz, hgx] = hill(x);
  z += hz; gx += hgx;
  grad.gx = gx; grad.gy = gy;
  return z;
}

export function trackSurface(_x: number, y: number): SurfaceParams {
  const ay = Math.abs(y);
  if (ay <= KERB_IN) return SURFACES.dryAsphalt;
  if (ay < KERB_OUT) return SURFACES.kerb;
  return SURFACES.grass;
}

export function testTrackGround(): Ground {
  return new FunctionGround(trackHeight, trackSurface);
}

export const TEST_TRACK_EXTENT = { x0: -50, x1: 600, y0: -20, y1: 20, spacing: 1 } as const;
