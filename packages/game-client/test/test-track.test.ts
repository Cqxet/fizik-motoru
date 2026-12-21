import { describe, expect, it } from 'vitest';
import { SURFACES } from '@ccs/physics-core';
import { trackHeight, trackSurface } from '../src/scenes/test-track.ts';

const g = { gx: 0, gy: 0 };
const h = (x: number, y: number): number => trackHeight(x, y, { gx: 0, gy: 0 });

describe('test pisti zemini', () => {
  it('analitik gradyan sonlu farkla tutarlı (kerb, tümsek, yokuş)', () => {
    const pts: Array<[number, number]> = [[50, 6.4], [50, -6.7], [150.4, 2], [151.1, 1], [305, 0], [350, 0], [395, 0]];
    const e = 1e-5;
    for (const [x, y] of pts) {
      trackHeight(x, y, g);
      expect(g.gx).toBeCloseTo((h(x + e, y) - h(x - e, y)) / (2 * e), 4);
      expect(g.gy).toBeCloseTo((h(x, y + e) - h(x, y - e)) / (2 * e), 4);
    }
  });

  it('yükseklikler sürekli; yokuş sonunda zemin seviyesine döner; tümsek ve kerb yükseklikleri', () => {
    let prev = h(-50, 0);
    for (let x = -50; x <= 600; x += 0.25) { const z = h(x, 0); expect(Math.abs(z - prev)).toBeLessThan(0.02); prev = z; }
    expect(Math.abs(h(450, 0))).toBeLessThan(1e-3);
    expect(h(150.75, 2)).toBeCloseTo(0.06, 9);
    expect(h(150.75, -2)).toBe(0);
    expect(h(50, 6.5)).toBeCloseTo(0.04, 9);
    expect(h(350, 0)).toBeGreaterThan(1);
  });

  it('yüzeyler: şeritte asfalt, kenarda kerb, dışarıda çim', () => {
    expect(trackSurface(0, 0)).toBe(SURFACES.dryAsphalt);
    expect(trackSurface(0, 6.5)).toBe(SURFACES.kerb);
    expect(trackSurface(0, -10)).toBe(SURFACES.grass);
  });
});
