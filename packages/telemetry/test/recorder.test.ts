import { describe, expect, it } from 'vitest';
import { TelemetryRecorder } from '../src/index.ts';

/** Analitik kaynak: x(t) = 2t (sabit hız), fizik adımı dt ile ilerler. */
function run(dt: number, T: number, rate: number) {
  const src = { t: 0 };
  const rec = new TelemetryRecorder(src, [{ name: 'x', unit: 'm', sample: (s) => 2 * s.t }], rate);
  rec.sampleNow();
  const n = Math.round(T / dt);
  for (let i = 0; i < n; i++) { src.t += dt; rec.step(dt); }
  return rec;
}

describe('TelemetryRecorder', () => {
  it('kayıt sayısı ve zaman ızgarası fizik adımından bağımsız (240/480/960 Hz)', () => {
    const lens = [240, 480, 960].map((hz) => run(1 / hz, 2, 100).length);
    expect(new Set(lens).size).toBe(1);
    expect(lens[0]).toBe(201);
    const t = run(1 / 480, 2, 100).timeColumn();
    for (let i = 0; i < t.length; i++) expect(t[i]).toBeCloseTo(i / 100, 12);
  });

  it('örnek değeri en çok bir fizik adımı kadar gecikir', () => {
    for (const hz of [240, 960]) {
      const rec = run(1 / hz, 1, 100);
      const x = rec.channel('x'), t = rec.timeColumn();
      for (let i = 1; i < x.length; i++) {
        expect(x[i]! - 2 * t[i]!).toBeGreaterThanOrEqual(-1e-9);
        expect(x[i]! - 2 * t[i]!).toBeLessThanOrEqual(2 / hz + 1e-9);
      }
    }
  });

  it('istatistik, eşik geçişi ve CSV', () => {
    const rec = run(1 / 1000, 1, 100);
    const s = rec.stats('x');
    expect(s.min).toBe(0);
    expect(s.max).toBeCloseTo(2, 6);
    expect(rec.firstCrossing('x', 1)).toBeCloseTo(0.5, 2);
    expect(rec.firstCrossing('x', 5)).toBeNull();
    const csv = rec.toCSV().split('\n');
    expect(csv[0]).toBe('t [s],x [m]');
    expect(csv.length).toBe(rec.length + 1);
  });

  it('kanal adı tekrarı ve geçersiz frekans reddedilir', () => {
    const c = { name: 'a', unit: '1', sample: () => 0 };
    expect(() => new TelemetryRecorder({}, [c, c], 10)).toThrow();
    expect(() => new TelemetryRecorder({}, [c], 0)).toThrow();
  });
});
