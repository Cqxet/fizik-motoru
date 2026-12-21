import { describe, expect, it } from 'vitest';
import {
  PhysicsInvariantError,
  assertAllFinite,
  assertFinite,
  assertInRange,
  assertNonNegative,
  assertPositive,
} from '../src/index.ts';

describe('assertFinite', () => {
  it('sonlu değerleri olduğu gibi döndürür', () => {
    expect(assertFinite('m', 1570)).toBe(1570);
    expect(assertFinite('x', -0)).toBe(-0);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    '%s değerini reddeder ve büyüklüğün adını taşır',
    (bad) => {
      try {
        assertFinite('chassis.velocity.x', bad);
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(PhysicsInvariantError);
        const err = e as PhysicsInvariantError;
        expect(err.kind).toBe('non-finite');
        expect(err.quantity).toBe('chassis.velocity.x');
        expect(Object.is(err.value, bad)).toBe(true);
      }
    },
  );
});

describe('assertAllFinite', () => {
  it('Float64Array içindeki ilk bozuk elemanın indeksini raporlar', () => {
    const state = new Float64Array([0, 1, 2, Number.NaN, Number.POSITIVE_INFINITY]);
    expect(() => assertAllFinite('state', state)).toThrowError(/state\[3\]/);
  });

  it('temiz durumu kabul eder', () => {
    expect(() => assertAllFinite('state', [0, 1e-300, -1e300])).not.toThrow();
  });
});

describe('aralık denetimleri', () => {
  it('assertInRange sınırları dahil kabul eder', () => {
    expect(assertInRange('throttle', 0, 0, 1)).toBe(0);
    expect(assertInRange('throttle', 1, 0, 1)).toBe(1);
    expect(() => assertInRange('throttle', 1.0001, 0, 1)).toThrow(PhysicsInvariantError);
    expect(() => assertInRange('throttle', Number.NaN, 0, 1)).toThrow(/non-finite/);
  });

  it('assertPositive sıfırı ve negatifi reddeder (ör. kütle)', () => {
    expect(assertPositive('mass', 1e-9)).toBe(1e-9);
    expect(() => assertPositive('mass', 0)).toThrow(/kesin pozitif/);
    expect(() => assertPositive('mass', -1)).toThrow(PhysicsInvariantError);
  });

  it('assertNonNegative sıfırı kabul eder, negatifi reddeder (ör. normal kuvvet)', () => {
    expect(assertNonNegative('Fz', 0)).toBe(0);
    expect(() => assertNonNegative('Fz', -1e-12)).toThrow(/negatif olamaz/);
  });
});
