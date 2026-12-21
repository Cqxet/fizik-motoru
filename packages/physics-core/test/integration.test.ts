import { describe, expect, it } from 'vitest';
import { ExplicitEuler, FixedStepClock, RungeKutta4, SymplecticEuler, type Acceleration, type Derivative } from '../src/index.ts';

describe('FixedStepClock', () => {
  it('60 FPS karelerde 240 Hz fizik: her karede tam 4 adım, alpha ~0', () => {
    const c = new FixedStepClock(1 / 240);
    for (let i = 0; i < 600; i++) {
      expect(c.advance(1 / 60)).toBe(4);
      expect(c.alpha).toBeLessThan(1e-6);
    }
  });

  it('düzensiz kare sürelerinde toplam adım sayısı = toplam süre / dt; alpha [0, 1)', () => {
    const c = new FixedStepClock(1 / 240);
    let steps = 0;
    let t = 0;
    const frames = [0.016, 0.007, 0.033, 0.0001, 0.05, 0.0169, 0.008];
    for (let k = 0; k < 1000; k++) {
      const f = frames[k % frames.length]!;
      t += f;
      steps += c.advance(f);
      expect(c.alpha).toBeGreaterThanOrEqual(0);
      expect(c.alpha).toBeLessThan(1);
    }
    expect(steps).toBe(Math.floor(t * 240 + 1e-9));
  });

  it('aşırı yükte adım sayısını sınırlar ve atılan süreyi gizlemez', () => {
    const c = new FixedStepClock(1 / 240, 32);
    expect(c.advance(1)).toBe(32);
    expect(c.droppedTime).toBeCloseTo(208 / 240, 12);
  });

  it('geçersiz kare süresini reddeder', () => {
    const c = new FixedStepClock(1 / 240);
    expect(() => c.advance(-0.001)).toThrow();
    expect(() => c.advance(Number.NaN)).toThrow();
    expect(() => new FixedStepClock(0)).toThrow();
  });
});

// Harmonik osilatör x'' = −ω²x, ω = 2π (1 Hz). Analitik: x = cos ωt, v = −ω sin ωt.
const W = 2 * Math.PI;
const energy = (x: number, v: number): number => 0.5 * v * v + 0.5 * W * W * x * x;
const oscDeriv: Derivative = (_t, y, out) => {
  out[0] = y[1]!;
  out[1] = -W * W * y[0]!;
};
const oscAccel: Acceleration = (_t, x, _v, out) => {
  out[0] = -W * W * x[0]!;
};

describe('ADD entegratörleri: harmonik osilatör', () => {
  const dt = 1 / 240;
  const n = 24_000; // 100 periyot
  const E0 = energy(1, 0);

  it('açık Euler enerjiyi her adımda tam (1 + ω²dt²) katı büyütür (analitik)', () => {
    const y = new Float64Array([1, 0]);
    const ee = new ExplicitEuler(2);
    for (let i = 0; i < n; i++) ee.step(oscDeriv, i * dt, y, dt);
    const expected = Math.pow(1 + W * W * dt * dt, n);
    expect(energy(y[0]!, y[1]!) / E0 / expected - 1).toBeLessThan(1e-9);
    expect(expected).toBeGreaterThan(1e7); // kararsız: 100 s'de enerji 10⁷ katı
  });

  it('simplektik Euler: enerji sapması sınırlı (< ω·dt) ve büyümüyor', () => {
    const x = new Float64Array([1]), v = new Float64Array([0]);
    const se = new SymplecticEuler(1);
    let firstMax = 0, lastMax = 0;
    for (let i = 0; i < n; i++) {
      se.step(oscAccel, i * dt, x, v, dt);
      const dev = Math.abs(energy(x[0]!, v[0]!) / E0 - 1);
      if (i < 240) firstMax = Math.max(firstMax, dev);
      if (i >= n - 240) lastMax = Math.max(lastMax, dev);
    }
    expect(firstMax).toBeLessThan(W * dt);
    expect(lastMax / firstMax).toBeLessThan(1.01);
  });

  it('RK4: 100 periyotta enerji sapması < 1e-6', () => {
    const y = new Float64Array([1, 0]);
    const rk = new RungeKutta4(2);
    for (let i = 0; i < n; i++) rk.step(oscDeriv, i * dt, y, dt);
    expect(Math.abs(energy(y[0]!, y[1]!) / E0 - 1)).toBeLessThan(1e-6);
  });

  it('yakınsama derecesi: açık Euler 1, RK4 4 (adım yarıya inince hata 2 ve 16 kat azalır)', () => {
    const errAt = (stepper: 'euler' | 'rk4', h: number): number => {
      const y = new Float64Array([1, 0]);
      const s = stepper === 'euler' ? new ExplicitEuler(2) : new RungeKutta4(2);
      const steps = Math.round(1 / h);
      for (let i = 0; i < steps; i++) s.step(oscDeriv, i * h, y, h);
      return Math.hypot(y[0]! - Math.cos(W), y[1]! + W * Math.sin(W));
    };
    const re = errAt('euler', 1 / 960) / errAt('euler', 1 / 1920);
    const rr = errAt('rk4', 1 / 60) / errAt('rk4', 1 / 120);
    expect(re).toBeGreaterThan(1.9);
    expect(re).toBeLessThan(2.1);
    expect(rr).toBeGreaterThan(15);
    expect(rr).toBeLessThan(17);
  });
});
