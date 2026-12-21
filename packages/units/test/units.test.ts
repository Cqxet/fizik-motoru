import { describe, expect, it } from 'vitest';
import * as u from '../src/index.ts';

describe('bilinen referans değerler', () => {
  it('hız', () => {
    expect(u.fromKmh(100)).toBeCloseTo(27.777_777_78, 8);
    expect(u.fromMph(60)).toBeCloseTo(26.8224, 10); // 60 mph = 26.8224 m/s (tam)
  });

  it('açısal hız: 60 rpm = 2π rad/s', () => {
    expect(u.fromRpm(60)).toBeCloseTo(2 * Math.PI, 12);
  });

  it('basınç: 1 psi ≈ 6894.757 Pa, 1 bar = 1e5 Pa', () => {
    expect(u.PASCALS_PER_PSI).toBeCloseTo(6894.757_293_168, 6);
    expect(u.fromBar(1)).toBe(100_000);
  });

  it('güç: 1 hp ≈ 745.6999 W, 1 PS = 735.49875 W', () => {
    expect(u.WATTS_PER_HP).toBeCloseTo(745.699_871_582_27, 8);
    expect(u.WATTS_PER_PS).toBeCloseTo(735.498_75, 10);
  });

  it('tork: 1 lbf·ft ≈ 1.355818 N·m', () => {
    expect(u.NEWTON_METRES_PER_LBFT).toBeCloseTo(1.355_817_948_331_4, 10);
  });

  it('jant çapı: 18 inç = 0.4572 m', () => {
    expect(u.fromInch(18)).toBeCloseTo(0.4572, 12);
  });

  it('sıcaklık: 25 °C = 298.15 K', () => {
    expect(u.fromCelsius(25)).toBeCloseTo(298.15, 12);
  });
});

describe('gidiş-dönüş (round-trip) tutarlılığı', () => {
  const pairs: ReadonlyArray<readonly [string, (x: number) => number, (x: number) => number]> = [
    ['kmh', u.fromKmh, u.toKmh],
    ['mph', u.fromMph, u.toMph],
    ['rpm', u.fromRpm, u.toRpm],
    ['deg', u.fromDeg, u.toDeg],
    ['mm', u.fromMm, u.toMm],
    ['inch', u.fromInch, u.toInch],
    ['lb', u.fromLb, u.toLb],
    ['bar', u.fromBar, u.toBar],
    ['psi', u.fromPsi, u.toPsi],
    ['kw', u.fromKw, u.toKw],
    ['hp', u.fromHp, u.toHp],
    ['ps', u.fromPs, u.toPs],
    ['lbft', u.fromLbFt, u.toLbFt],
    ['celsius', u.fromCelsius, u.toCelsius],
    ['g', u.fromG, u.toG],
  ];

  it.each(pairs)('%s', (_name, from, to) => {
    for (const x of [-1234.5, -1, 0, 0.001, 1, 7900, 1e6]) {
      const back = to(from(x));
      expect(Math.abs(back - x)).toBeLessThanOrEqual(1e-12 * Math.max(1, Math.abs(x)));
    }
  });
});
